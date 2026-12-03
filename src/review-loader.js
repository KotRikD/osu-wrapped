import {reportDatabaseStatus} from './database-status.js';
const modes=['osu','taiko','fruits','mania'];
export function validReview(value){return value&&Number.isSafeInteger(value.user?.id)&&value.user.id>0&&typeof value.user.username==='string'&&modes.includes(value.mode)&&Number.isInteger(value.sampleCount)&&value.sampleCount>=0&&value.sampleCount<=200&&['top','months','mappers','artists'].every(key=>Array.isArray(value[key]));}
const pause=(ms,signal)=>new Promise((resolve,reject)=>{if(signal?.aborted){reject(signal.reason);return;}const stop=()=>{clearTimeout(timer);reject(signal.reason);};const timer=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve();},ms);signal?.addEventListener('abort',stop,{once:true});});
export async function loadReview({url,queueClient=null,essentialChoice=()=>false,onDetailChoice=()=>{},signal=null,fetchImpl=fetch,prepare=async()=>{},onProgress=()=>{},onQueue=()=>{},now=Date.now,sleep=pause}={}){
 async function retry(operation,phase){let attempts=0;for(;;){try{signal?.throwIfAborted();return await operation();}catch(error){signal?.throwIfAborted();if([400,401,403,409,423].includes(error.status))throw error;
  const delay=Math.max(Math.min(60000,5000*2**Math.min(attempts++,4)),Number.isFinite(error.retryAt)?error.retryAt-now():0);
  onProgress('waiting',{phase,message:error.message||'Waiting for services or API allowance.',until:now()+delay});await sleep(delay,signal);signal?.throwIfAborted();onProgress(phase);
 }}}
 let essentialMode=null;
 async function get(stage,selectedMode){const endpoint=new URL(url,'https://wrapped.invalid');endpoint.searchParams.set('stage',stage);if(queueClient)endpoint.searchParams.set('client',queueClient);if(selectedMode)endpoint.searchParams.set('mode',selectedMode);
  for(;;){
  if(essentialMode??essentialChoice())endpoint.searchParams.set('detail','essential');else endpoint.searchParams.delete('detail');
  const response=await fetchImpl(endpoint.pathname+endpoint.search,{cache:'no-store',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(30000)]):AbortSignal.timeout(30000)});let body;try{body=await response.json();}catch{throw Error('Incomplete server response.');}
  reportDatabaseStatus(response,body);
  if(response.status===202&&['queued','processing'].includes(body.queue?.status)){
   onQueue(body.queue.status);
   const phase=stage==='full'?'details':stage,seconds=Math.max(3,Math.min(60,Number(body.queue.retryAfter)||10));
   const message=body.queue.status==='processing'?'Your profile is already being prepared.': 'You are currently number '+Math.max(1,Number(body.queue.position)||1)+' in the profile queue.';
   onProgress('waiting',{phase,message,queue:true,total:Number.isFinite(body.queue.total)?body.queue.total:null,position:body.queue.status==='queued'?Math.max(1,Number(body.queue.position)||1):null,until:now()+seconds*1000});await sleep(seconds*1000,signal);signal?.throwIfAborted();onProgress(phase);continue;
  }
  onQueue(null);
  if(!response.ok){const error=Error(body.error||'Unable to load your review.');error.status=response.status;const header=response.headers?.get('retry-after'),seconds=Number(header),date=Date.parse(header);error.retryAt=header?(Number.isFinite(seconds)?now()+Math.max(0,seconds)*1000:date):[429,503].includes(response.status)?now()+60000:0;throw error;}
  if(!validReview(body)||(endpoint.searchParams.get('mode')&&body.mode!==endpoint.searchParams.get('mode')))throw Error('Incomplete profile or score data.');return body;}
 }
 const pending=message=>Object.assign(Error(message),{retryAt:now()+60000});
 onProgress('core');let core=await retry(async()=>{const value=await get('core');if(value.sampleCount===0&&value.mapping?.status!=='ready')throw pending('Mapping eligibility is not ready.');return value;},'core');
 async function finish(value){
  onProgress('artwork');await retry(()=>prepare(value),'artwork');return {data:value};
 }
 essentialMode=Boolean(core.essentialsOnly);onDetailChoice(essentialMode);
 if(core.loadingStatus?.complete===true)return finish(core);
 const processedTags=value=>(value.skillsets?.checked??0)+(value.skillsets?.unavailable??0);
 const tagsComplete=value=>value.sampleCount===0||(value.skillsets?.total===value.sampleCount&&Number.isInteger(value.skillsets.checked)&&processedTags(value)===value.sampleCount);
 if(!essentialMode)onProgress('tags',{checked:processedTags(core),total:core.sampleCount});
 while(!essentialMode&&!tagsComplete(core)){
  core=await retry(async()=>{const value=await get('tags',core.mode);if(value.user.id!==core.user.id||value.sampleCount!==core.sampleCount)throw Object.assign(Error('Your score selection changed. Please reload the page.'),{status:409});
   const checked=processedTags(value);if(!Number.isInteger(checked)||checked<=processedTags(core)||checked>core.sampleCount||value.skillsets.total!==core.sampleCount)throw pending('User tags are still loading.');return value;},'tags');
  onProgress('tags',{checked:processedTags(core),total:core.sampleCount});
 }
 onProgress('details');let value,previousProgress='',stalled=0;
 for(;;){
  value=await retry(()=>get('full',core.mode),'details');
  if(value.user.id!==core.user.id||value.sampleCount!==core.sampleCount)throw Object.assign(Error('Your score selection changed. Please reload the page.'),{status:409});
  const status=value.loadingStatus;
  if(status?.complete===true){value={...value,skillsets:value.essentialsOnly||tagsComplete(value)?value.skillsets:core.skillsets};break;}
  const checks=Array.isArray(status?.checks)?status.checks:[];
  onProgress('details',{checks});
  const progress=JSON.stringify(checks.map(check=>[check.name,check.complete,check.checked,check.total]));stalled=progress===previousProgress?stalled+1:0;previousProgress=progress;
  const serverDelay=Number.isFinite(status?.retryAfterMs)?Math.max(1100,Math.min(60000,status.retryAfterMs)):60000;
  const delay=Math.max(serverDelay,Math.min(15000,1100*2**Math.min(stalled,4)));
  const pendingNames=checks.filter(check=>!check.complete).map(check=>check.name).join(', ')||'Additional details';
  if(delay>1500)onProgress('waiting',{phase:'details',message:'Waiting for '+pendingNames+'.',until:now()+delay});
  await sleep(delay,signal);signal?.throwIfAborted();onProgress('details',{checks});
 }
 return finish(value);
}
