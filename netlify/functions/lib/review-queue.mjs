import {recordDatabaseRead} from './batch-timing.mjs';
import {databaseWarning} from './database-diagnostics.mjs';
import {createHmac,randomUUID,createHash} from 'node:crypto';
import {reviewStorage,encryptReview,decryptReview} from './review-storage.mjs';
// Keep a minute of headroom before inactive queue entries expire.
function queuePollSeconds(position){
 if(position<=5)return 10;
 if(position<=15)return 20;
 if(position<=30)return 40;
 return 60;
}
function batchProgress(previous,data,longRetry){
 const marks={...previous};
 let advanced=false;
 function record(key,value){
  if(Number.isSafeInteger(value)&&value>(marks[key]??0)){
   marks[key]=value;
   advanced=true;
  }
 }
 if(data){
  record('stage',data.loadingStatus?3:data.loadStage==='tags'?2:1);
  const processedTags=data.skillsets?.checked+(data.skillsets?.unavailable||0);
  record('tags',processedTags);
  for(const check of data.loadingStatus?.checks||[]){
   record(check.name,check.checked);
   if(check.complete)record(check.name+' complete',1);
  }
  // The loader backs off for a minute when a tag batch cannot improve coverage.
  if(data.loadStage==='tags'&&processedTags<data.sampleCount&&
     processedTags<=(previous.tags??0))longRetry=true;
  if(data.loadStage==='core'&&data.sampleCount===0&&data.mapping?.status!=='ready')longRetry=true;
  if(data.loadingStatus?.retryAfterMs>=30000)longRetry=true;
 }
 return {marks,advanced,longRetry};
}
export function createReviewQueue({query=(...args)=>reviewStorage.query(...args),config=()=>({databaseUrl:process.env.DATABASE_URL,secret:process.env.SESSION_SECRET,clientId:process.env.OSU_CLIENT_ID})}={},now=Date.now){
 let retryAt=0;
 return {async claim(userId,mode,client=null,{generationPaused=false}={}){
  const cfg=config();if(!cfg.databaseUrl)return {status:'disabled'};if(now()<retryAt)return {status:'unavailable',retryAfter:30};
  try{
   if(!Number.isSafeInteger(userId)||userId<=0||!['osu','taiko','fruits','mania'].includes(mode))throw Error('Invalid queue identity');
   const budget=createHash('sha256').update('osu-api:'+String(cfg.clientId||'default')).digest('hex');
   const job=createHmac('sha256',cfg.secret).update('review:'+userId+':'+mode+':v1').digest('hex'),worker=randomUUID();
   let value;
   for(let attempt=0;attempt<2;attempt++){
    const rows=await query(cfg.databaseUrl,'SELECT wrapped_review_claim_v2($1,$2,$3,$4) AS job',[budget,job,worker,client]);value=rows[0]?.job;
    if(value?.status!=='complete')break;
    recordDatabaseRead('completedWrap',value.result);
    const data=decryptReview(value.result,cfg.secret);if(!data)throw Error('Invalid saved review');
    delete data.upgradeScores;
    if(Array.isArray(data.favoriteScoreMaps?.mappers)&&Array.isArray(data.favoriteScoreMaps?.artists)&&(!data.skillsets?.rows?.length||data.skillsets.rows.every(row=>Array.isArray(row.maps))))return {status:'complete',data};
    if(generationPaused||value.generationPaused)return {status:'paused'};
    // Refresh only this obsolete completed result. Active/queued jobs and job keys are untouched.
    await query(cfg.databaseUrl,"UPDATE wrapped_review_jobs SET state='queued',result=NULL,expires_at=NULL,queued_at=clock_timestamp(),admitted_at=NULL,lease_until=NULL,work_until=NULL,worker_id=NULL,departed_until=NULL,resume_until=NULL WHERE budget_key=$1 AND job_key=$2 AND state='complete' AND result=$3 RETURNING job_key",[budget,job,value.result]);
   }
   if(value?.status==='paused'||value?.status==='maintenance'||value?.status==='closed')return {status:value.status};
   if(value?.status==='active')return {status:'active',budget,job,worker,progress:value.progress};
   let total=value?.status==='queued'&&Number.isSafeInteger(value.total)?Math.max(Number(value.position)||1,value.total):null;
   // Older queue functions return only the position until the SQL migration is applied.
   if(value?.status==='queued'&&total===null){try{const counts=await query(cfg.databaseUrl,"SELECT count(*)::integer AS total FROM wrapped_review_jobs WHERE budget_key=$1 AND (state='active' OR (state='queued' AND departed_until IS NULL AND last_seen_at>clock_timestamp()-interval '2 minutes'))",[budget]);if(Number.isFinite(Number(counts[0]?.total)))total=Math.max(Number(value.position)||1,Number(counts[0].total));}catch{}}
   if(value?.status==='queued'||value?.status==='processing')return {status:value.status,position:Number(value.position)||0,total,retryAfter: value.status==='processing'?3:queuePollSeconds(Number(value.position)||1)};
   throw Error('Invalid queue response');
  }catch(error){databaseWarning('profile queue / completed-results cache',error);retryAt=now()+30000;return {status:'unavailable',retryAfter:30};}
 },async refresh(userId,mode,upgrade=false){
  if(!Number.isSafeInteger(userId)||userId<=0||!['osu','taiko','fruits','mania'].includes(mode))throw Object.assign(Error('Invalid review identity.'),{status:400});
  const cfg=config();if(!cfg.databaseUrl)return {status:'disabled'};
  const budget=createHash('sha256').update('osu-api:'+String(cfg.clientId||'default')).digest('hex');
  const job=createHmac('sha256',cfg.secret).update('review:'+userId+':'+mode+':v1').digest('hex');
  try{
   if(upgrade){
    const [row]=await query(cfg.databaseUrl,"SELECT result FROM wrapped_review_jobs WHERE budget_key=$1 AND job_key=$2 AND state='complete'",[budget,job]);
    if(!row)return {status:'queued'}; // Claim normally if the completed cache expired or an upgrade is already active.
    const review=decryptReview(row.result,cfg.secret);
    if(!review?.essentialsOnly)return {status:'complete'};
    if(Array.isArray(review.upgradeScores)){
     const changed=await query(cfg.databaseUrl,"UPDATE wrapped_review_jobs SET state='queued',expires_at=NULL,queued_at=clock_timestamp(),last_seen_at=clock_timestamp(),admitted_at=NULL,lease_until=NULL,work_until=NULL,worker_id=NULL,departed_until=NULL,resume_until=NULL,client_id=NULL WHERE budget_key=$1 AND job_key=$2 AND state='complete' AND result=$3 RETURNING job_key",[budget,job,row.result]);
     if(!changed.length)throw Object.assign(Error('Another request updated this Wrap. Please retry.'),{status:409});
     return {status:'queued'};
    }
   }
   const rows=await query(cfg.databaseUrl,"UPDATE wrapped_review_jobs SET state='queued',result=NULL,expires_at=NULL,queued_at=clock_timestamp(),last_seen_at=clock_timestamp(),admitted_at=NULL,lease_until=NULL,work_until=NULL,worker_id=NULL,departed_until=NULL,resume_until=NULL,client_id=NULL WHERE budget_key=$1 AND job_key=$2 AND state='complete' RETURNING job_key",[budget,job]);
   if(!rows.length){const existing=await query(cfg.databaseUrl,'SELECT state FROM wrapped_review_jobs WHERE budget_key=$1 AND job_key=$2',[budget,job]);if(existing.length)throw Object.assign(Error('Your Wrapped is already queued or generating. Please wait for it to finish.'),{status:409});}
   return {status:'queued'};
  }catch(error){if(error.status===409)throw error;throw Object.assign(Error('Unable to refresh your Wrapped right now. Your current results are still available. Please try again shortly.'),{status:503});}
 },async signOut(userId,client){
  const cfg=config();if(!cfg.databaseUrl)return {status:'disabled'};
  if(!Number.isSafeInteger(userId)||userId<=0||typeof client!=='string'||!/^[a-f0-9-]{36}$/.test(client))throw Object.assign(Error('Invalid queue identity'),{status:400});
  const budget=createHash('sha256').update('osu-api:'+String(cfg.clientId||'default')).digest('hex');
  const jobs=['osu','taiko','fruits','mania'].map(mode=>createHmac('sha256',cfg.secret).update('review:'+userId+':'+mode+':v1').digest('hex'));
  try{
   await query(cfg.databaseUrl,"UPDATE wrapped_review_jobs SET state=CASE WHEN work_until>clock_timestamp() THEN state ELSE 'queued' END,departed_until=clock_timestamp(),resume_until=NULL,lease_until=clock_timestamp() WHERE budget_key=$1 AND job_key=ANY($2::text[]) AND client_id=$3 AND state<>'complete'",[budget,jobs,client]);return {status:'removed'};
  }catch{return {status:'unavailable'};}
 },async depart(userId,client){
  const cfg=config();if(!cfg.databaseUrl||now()<retryAt)return {status:'disabled'};
  if(!Number.isSafeInteger(userId)||userId<=0||typeof client!=='string'||!/^[a-f0-9-]{36}$/.test(client))throw Object.assign(Error('Invalid queue identity'),{status:400});
  const budget=createHash('sha256').update('osu-api:'+String(cfg.clientId||'default')).digest('hex');
  const jobs=['osu','taiko','fruits','mania'].map(mode=>createHmac('sha256',cfg.secret).update('review:'+userId+':'+mode+':v1').digest('hex'));
  try{await query(cfg.databaseUrl,'SELECT wrapped_review_depart($1,$2::text[],$3)',[budget,jobs,client]);return {status:'departed'};}
  catch{retryAt=now()+30000;return {status:'unavailable'};}
 },async generatedCount(){
  const cfg=config();if(!cfg.databaseUrl)return null;
  try{const rows=await query(cfg.databaseUrl,'SELECT total FROM wrapped_review_generation_stats WHERE id=1');const total=Number(rows[0]?.total);return Number.isSafeInteger(total)&&total>=0?total:null;}
  catch(error){databaseWarning('generated Wrapped counter',error);return null;}
 },async readCheckpoint(ticket){
  const checkpoint={checkedTags:new Map(),checkedAttributes:new Map(),dates:new Map(),tagFailures:new Map(),attributeFailures:new Map()};
  if(ticket.status!=='active')return checkpoint;
  const cfg=config();
  let rows;
  try{
   rows=await query(cfg.databaseUrl,'SELECT result FROM wrapped_review_jobs WHERE budget_key=$1 AND job_key=$2 AND worker_id=$3',[ticket.budget,ticket.job,ticket.worker]);
  }catch(error){
   databaseWarning('generation progress',error);
   throw Object.assign(Error('Unable to resume generation checks yet. Please wait.'),{status:503});
  }
  if(!rows.length)throw Object.assign(Error('Your profile job is being resumed. Please wait.'),{status:503});
  if(!rows[0].result)return checkpoint;
  recordDatabaseRead('checkpoint',rows[0].result);
  const saved=decryptReview(rows[0].result,cfg.secret);
  if(saved?.essentialsOnly&&Array.isArray(saved.upgradeScores))return {...checkpoint,upgrade:saved};
  if(!Array.isArray(saved?.checkedTags)||(saved.checkedAttributes!==undefined&&!Array.isArray(saved.checkedAttributes)))
   throw Object.assign(Error('Unable to read saved generation checks. Please retry.'),{status:503});
  return {checkedTags:new Map(saved.checkedTags),checkedAttributes:new Map(saved.checkedAttributes),dates:new Map(saved.dates),tagFailures:new Map(saved.tagFailures),attributeFailures:new Map(saved.attributeFailures),...(saved.upgrade?{upgrade:saved.upgrade}:{})};
 },async release(ticket,data,checkpoint=null,longRetry=false){
  if(ticket.status!=='active')return;
  const cfg=config(),complete=data?.loadingStatus?.complete===true;
  const payload=complete?data:checkpoint?{checkedTags:[...checkpoint.checkedTags],checkedAttributes:[...checkpoint.checkedAttributes],dates:[...(checkpoint.dates||[])],tagFailures:[...(checkpoint.tagFailures||[])],attributeFailures:[...(checkpoint.attributeFailures||[])],upgrade:checkpoint.upgrade}:null;
  const result=payload?encryptReview(payload,cfg.secret):null;
  const params=[ticket.budget,ticket.job,ticket.worker,complete,result];
  let progressUpdate='';
  // Older queue functions omit progress; keep existing jobs usable during rollout.
  if(ticket.progress){
   const progress=batchProgress(ticket.progress,data,longRetry);
   params.push(JSON.stringify(complete?{}:progress.marks),progress.longRetry,progress.advanced);
   progressUpdate=`progress_marks=$6::jsonb, last_progress_at=CASE
    WHEN $7::boolean THEN '-infinity'::timestamptz WHEN $8::boolean THEN clock_timestamp() ELSE last_progress_at END,`;
  }
  let rows;try{rows=await query(cfg.databaseUrl,`WITH finished AS (
 UPDATE wrapped_review_jobs SET ${progressUpdate} state=CASE WHEN $4::boolean THEN 'complete' WHEN departed_until IS NOT NULL THEN 'queued' ELSE state END, result=COALESCE($5,result), expires_at=CASE WHEN $4::boolean THEN now()+interval '1 hour' ELSE expires_at END, work_until=NULL, worker_id=NULL, last_seen_at=now() WHERE budget_key=$1 AND job_key=$2 AND worker_id=$3 AND work_until>now() RETURNING job_key
), counted AS (
 INSERT INTO wrapped_review_generation_events(job_key) SELECT job_key FROM finished WHERE $4::boolean ON CONFLICT DO NOTHING RETURNING job_key
), bump AS (
 INSERT INTO wrapped_review_generation_stats(id,total) SELECT 1,count(*) FROM counted HAVING count(*)>0
 ON CONFLICT(id) DO UPDATE SET total=wrapped_review_generation_stats.total+EXCLUDED.total RETURNING total
)
SELECT job_key FROM finished`,params);}catch(error){databaseWarning('profile queue / completed-results cache',error);retryAt=now()+30000;return {status:'unavailable'};}
  if(!rows.length)throw Object.assign(Error('Your profile job is being resumed. Please wait.'),{status:503});
  if(complete)console.info('Wrapped profile generation completed');
 }};
}
export const reviewQueue=createReviewQueue();
