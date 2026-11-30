import test from 'node:test';
import assert from 'node:assert/strict';
import {createReviewQueue} from '../netlify/functions/lib/review-queue.mjs';
import {createSharedOsuFetch} from '../netlify/functions/lib/shared-osu-cache.mjs';
import {encryptReview,decryptReview} from '../netlify/functions/lib/review-storage.mjs';
import {loadReview} from '../src/review-loader.js';
const secret='test-queue-encryption-secret-at-least-32-characters',cfg={databaseUrl:'private',secret,clientId:123};
const full={favoriteScoreMaps:{mappers:[],artists:[]},user:{id:42,username:'Player'},mode:'osu',sampleCount:1,top:[],months:[],mappers:[],artists:[],skillsets:{total:1,checked:1,rows:[]},loadingStatus:{complete:true}};

test('queue identifies a user/mode without storing their identity or credentials and preserves completed reviews',async()=>{
 let params,status='active';const writes=[],writeSql=[];
 const query=async(url,sql,args)=>{if(sql.startsWith('SELECT')){params=args;return [{job:status==='complete'?{status,result:encryptReview(full,secret)}:{status,position:2}}];}writes.push(args);writeSql.push(sql);return [{job_key:'saved'}];};
 const queue=createReviewQueue({config:()=>cfg,query});
 const ticket=await queue.claim(42,'osu'),firstKey=params[1];assert.equal(ticket.status,'active');assert.match(firstKey,/^[a-f0-9]{64}$/);assert.ok(!JSON.stringify(params).includes('Player'));
 await queue.release(ticket,full);assert.match(writeSql[0],/expires_at=CASE WHEN \$4::boolean THEN now\(\)\+interval '1 hour' ELSE expires_at END/);assert.equal(writes[0][3],true);assert.deepEqual(decryptReview(writes[0][4],secret),full);assert.ok(!writes[0][4].includes('Player'));
 await queue.claim(42,'osu');assert.equal(params[1],firstKey);await queue.claim(42,'mania');assert.notEqual(params[1],firstKey);
 status='complete';assert.deepEqual((await queue.claim(42,'osu')).data,full);
 status='queued';assert.deepEqual(await queue.claim(42,'osu'),{status:'queued',position:2,total:null,retryAfter:10});
});

test('database outage reports unavailable for loader fallback; no database keeps local setup working',async()=>{
 const queue=createReviewQueue({config:()=>cfg,query:async()=>{throw Error('offline');}});
 assert.equal((await queue.claim(42,'osu')).status,'unavailable');
 assert.equal((await createReviewQueue({config:()=>({})}).claim(42,'osu')).status,'disabled');
});

test('incomplete batches release the work lock without completing the profile; stale workers cannot commit',async()=>{
 let args;const queue=createReviewQueue({config:()=>cfg,query:async(url,sql,value)=>{args=value;return [{job_key:'saved'}];}});
 await queue.release({status:'active',budget:'a',job:'b',worker:'c'},{loadingStatus:{complete:false}});assert.equal(args[3],false);assert.equal(args[4],null);
 const stale=createReviewQueue({config:()=>cfg,query:async()=>[]});await assert.rejects(stale.release({status:'active'},full),/resumed/);
});

test('shared successful JSON responses survive server-instance changes, keep personal tokens isolated, and share map metadata',async()=>{
 const cache=new Map();let calls=0;const keys=[];
 const query=async(url,sql,params)=>{keys.push(params[0]);if(sql.startsWith('SELECT'))return cache.has(params[0])?[{payload:cache.get(params[0])}]:[];cache.set(params[0],params[1]);return [];};
 const options={config:()=>cfg,query},fetchImpl=async()=>{calls++;return Response.json({id:42,username:'Player'});};
 const a=createSharedOsuFetch(fetchImpl,options),b=createSharedOsuFetch(fetchImpl,options);
 const auth=token=>({headers:{Authorization:'Bearer '+token}});
 await a('https://osu.ppy.sh/api/v2/me',auth('one'));assert.equal((await b('https://osu.ppy.sh/api/v2/me',auth('one')).then(r=>r.json())).id,42);assert.equal(calls,1);
 await b('https://osu.ppy.sh/api/v2/me',auth('two'));assert.equal(calls,2);
 await a('https://osu.ppy.sh/api/v2/beatmapsets/77',auth('one'));await b('https://osu.ppy.sh/api/v2/beatmapsets/77',{headers:{...auth('two').headers,'x-api-version':'20220705'}});assert.equal(calls,3);
 assert.ok([...cache.values()].every(value=>!value.includes('Player')));assert.ok(keys.every(value=>/^[a-f0-9]{64}$/.test(value)));
});

test('shared cache excludes failed responses, OAuth exchanges and replay downloads',async()=>{
 let queries=0,calls=0;const api=createSharedOsuFetch(async()=>{calls++;return new Response(null,{status:503});},{config:()=>cfg,query:async()=>{queries++;return [];}});
 await api('https://osu.ppy.sh/api/v2/me');assert.equal(queries,1);
 await api('https://osu.ppy.sh/oauth/token',{method:'POST'});await api('https://osu.ppy.sh/api/v2/scores/1/download');assert.equal(queries,1);assert.equal(calls,3);
});

test('queue polls slow down at the back and shorten as the same client advances',async()=>{
 const positions=[100,31,30,16,15,6,5,1];
 const waits=[];
 const queue=createReviewQueue({config:()=>cfg,query:async(url,sql)=>sql.startsWith('SELECT wrapped_review_claim')
  ? [{job:{status:'queued',position:positions.shift()}}]:[{total:100}]});
 await loadReview({url:'/api/wrapped',queueClient:'same-client',sleep:async ms=>{waits.push(ms);},fetchImpl:async url=>{
  assert.equal(new URL(url,'https://wrapped.invalid').searchParams.get('client'),'same-client');
  if(!positions.length)return Response.json(full);
  return Response.json({queue:await queue.claim(42,'osu','same-client')},{status:202});
 }});
 assert.deepEqual(waits,[60000,60000,40000,40000,20000,20000,10000,10000]);
});
test('queued profiles poll with a position and remain hidden until admitted and completely prepared',async()=>{
 let coreCalls=0,prepared=false;const progress=[],waits=[];
 const result=await loadReview({url:'/api/wrapped',sleep:async ms=>{waits.push(ms);assert.equal(prepared,false);},onProgress:(phase,value)=>{if(value?.message)progress.push(value.message);},prepare:()=>prepared=true,fetchImpl:async url=>{
  if(url.includes('stage=core')&&++coreCalls<3)return Response.json({queue:{status:coreCalls===1?'queued':'processing',position:2,retryAfter:3}},{status:202});
  return Response.json(full);
 }});assert.deepEqual(waits,[3000,3000]);assert.ok(progress.some(value=>value.includes('number 2')));assert.ok(progress.some(value=>value.includes('already')));assert.equal(prepared,true);assert.deepEqual(result.data,full);
});


test('authenticated API reports queue position or cached completion before doing any osu profile work',async()=>{
 const {handler}=await import('../netlify/functions/lib/api-handler.mjs');const {reviewQueue}=await import('../netlify/functions/lib/review-queue.mjs');const {seal}=await import('../netlify/functions/lib/security.mjs');
 const oldSecret=process.env.SESSION_SECRET,oldDatabase=process.env.DATABASE_URL,oldFetch=globalThis.fetch,oldClaim=reviewQueue.claim;
 process.env.SESSION_SECRET=secret;process.env.DATABASE_URL='configured';let requested;
 globalThis.fetch=async()=>{throw Error('Queued requests must not fetch a profile');};
 const event={path:'/api/wrapped',httpMethod:'GET',headers:{cookie:'ow_session='+seal({kind:'session',token:'private',userId:42,playmode:'osu',exp:Date.now()+60000})},queryStringParameters:{stage:'core',mode:'osu'}};
 const run=()=>handler(event,{now:()=>Date.parse('2026-12-01')});
 try{
  reviewQueue.claim=async(id,mode)=>{requested=[id,mode];return {status:'queued',position:3,retryAfter:10};};
  const queued=await run();assert.equal(queued.statusCode,202);assert.equal(JSON.parse(queued.body).queue.position,3);assert.deepEqual(requested,[42,'osu']);
  reviewQueue.claim=async()=>({status:'complete',data:full});assert.deepEqual(JSON.parse((await run()).body),full);
  const {apiBudget}=await import('../netlify/functions/lib/osu-api.mjs');const {reviewStorage}=await import('../netlify/functions/lib/review-storage.mjs');const oldBudget=apiBudget.query,oldStorage=reviewStorage.query;
  try{
   apiBudget.query=async()=>[{}];reviewStorage.query=async()=>[];
   globalThis.fetch=async url=>Response.json(String(url).includes('/scores/best?')?(String(url).includes('offset=0')?[{id:88,pp:100,passed:true,accuracy:.99,ended_at:'2026-06-01',mods:[],beatmap:{id:9,mode:'osu'},beatmapset:{id:77}}]:[]):{id:42,username:'Player',playmode:'osu'});
   reviewQueue.claim=async()=>({status:'unavailable'});const offline=await run();assert.equal(offline.statusCode,200);assert.equal(offline.headers['X-Wrapped-Database-Status'],'unavailable');assert.equal(JSON.parse(offline.body).user.id,42);assert.equal(JSON.parse(offline.body).sampleCount,1);
  }finally{apiBudget.query=oldBudget;reviewStorage.query=oldStorage;}

 }finally{reviewQueue.claim=oldClaim;globalThis.fetch=oldFetch;if(oldSecret===undefined)delete process.env.SESSION_SECRET;else process.env.SESSION_SECRET=oldSecret;if(oldDatabase===undefined)delete process.env.DATABASE_URL;else process.env.DATABASE_URL=oldDatabase;}
});


test('losing queue storage while finishing does not discard a finished review',async()=>{
 let queries=0,clock=0;
 const queue=createReviewQueue({config:()=>cfg,query:async()=>{queries++;throw Error('offline');}},()=>clock);
 assert.deepEqual(await queue.release({status:'active',budget:'a',job:'b',worker:'c'},full),{status:'unavailable'});
 assert.equal((await queue.claim(42,'osu')).status,'unavailable');assert.equal(queries,1);
 clock=31000;await queue.claim(42,'osu');assert.equal(queries,2);
});

test('shared cache outages back off while upstream profile requests continue',async()=>{
 let queries=0,calls=0,clock=0;
 const api=createSharedOsuFetch(async()=>{calls++;return Response.json({id:42});},{config:()=>cfg,now:()=>clock,query:async()=>{queries++;throw Error('offline');}});
 await api('https://osu.ppy.sh/api/v2/me');await api('https://osu.ppy.sh/api/v2/me');assert.equal(queries,1);assert.equal(calls,2);
 clock=61000;await api('https://osu.ppy.sh/api/v2/me');assert.equal(queries,2);assert.equal(calls,3);
});


test('obsolete completed skillset caches are refreshed without changing queue keys or bypassing admission',async()=>{
 const old={...full,skillsets:{...full.skillsets,rows:[{tag:'skillset/jumps',count:1}]}};const encrypted=encryptReview(old,secret),calls=[];let reads=0;
 const queue=createReviewQueue({config:()=>cfg,query:async(url,sql,args)=>{calls.push({sql,args});if(sql.startsWith('SELECT'))return [{job:++reads===1?{status:'complete',result:encrypted}:{status:'queued',position:3}}];return [{job_key:'refreshed'}];}});
 const result=await queue.claim(42,'osu');assert.equal(result.status,'queued');assert.equal(result.position,3);
 assert.equal(calls.length,4);assert.match(calls[3].sql,/count\(\*\)/);assert.equal(calls[0].args[1],calls[2].args[1]);assert.match(calls[1].sql,/state='complete' AND result=\$3/);assert.equal(calls[1].args[2],encrypted);
});
test('completed reviews already containing skillset maps remain cached',async()=>{
 const saved={...full,skillsets:{...full.skillsets,rows:[{tag:'skillset/jumps',count:1,maps:[{id:9,setId:77,count:1}]}]}};let reads=0;
 const queue=createReviewQueue({config:()=>cfg,query:async()=>{reads++;return [{job:{status:'complete',result:encryptReview(saved,secret)}}];}});
 assert.deepEqual((await queue.claim(42,'osu')).data,saved);assert.equal(reads,1);
});

test('an essentials upgrade reuses encrypted scores across batches without exposing them on cache hits',async()=>{
 const essential={...full,essentialsOnly:true,upgradeScores:[{id:22,mods:['DT']}]};
 let stored=encryptReview(essential,secret);
 const queue=createReviewQueue({config:()=>cfg,query:async(url,sql,args)=>{
  if(sql.startsWith('SELECT wrapped_review_claim'))return [{job:{status:'complete',result:stored}}];
  if(sql.startsWith('SELECT result'))return [{result:stored}];
  if(sql.startsWith('UPDATE')){assert.equal(args[2],stored);return [{job_key:'retained'}];}
  stored=args[4];return [{job_key:'saved'}];
 }});
 const cached=await queue.claim(42,'osu');
 assert.equal(cached.data.essentialsOnly,true);
 assert.equal('upgradeScores' in cached.data,false);
 assert.equal((await queue.refresh(42,'osu',true)).status,'queued');
 const ticket={status:'active',budget:'budget',job:'job',worker:'worker'};
 const progress=await queue.readCheckpoint(ticket);
 assert.deepEqual(progress.upgrade,essential);
 progress.checkedTags.set('22:osu',[]);
 await queue.release(ticket,{loadStage:'tags'},progress);
 const resumed=await queue.readCheckpoint(ticket);
 assert.deepEqual(resumed.upgrade,essential);
 assert.ok(resumed.checkedTags.has('22:osu'));
 await queue.release(ticket,full);
 assert.deepEqual(decryptReview(stored,secret),full);
});

test('large repetitive cached results shrink before encryption and round trip',()=>{
 const value={body:'a long repeatable beatmap title'.repeat(4096)};
 const encoded=encryptReview(value,secret);
 assert.ok(encoded.length<value.body.length/4);
 assert.deepEqual(decryptReview(encoded,secret),value);
});
