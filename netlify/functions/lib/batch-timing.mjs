import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash} from 'node:crypto';

const batches=new AsyncLocalStorage();

export function beginScheduledCall(){
 const calls=batches.getStore()?.calls;
 if(!calls)return;
 const call={start:performance.now(),sent:null,end:null,headers:null};
 calls.push(call);
 return call;
}

export function recordDatabaseRead(category,payload){
 if(typeof payload!=='string')return;
 const bytes=Buffer.byteLength(payload),reads=batches.getStore()?.databaseReads;
 if(!reads){
  if(category==='completedWrap')console.info('Wrapped cached result read',JSON.stringify({bytes}));
  return;
 }
 const entry=reads[category]??={count:0,bytes:0};
 entry.count++;
 entry.bytes+=bytes;
}

export async function timeBatch({client,stage},work){
 const calls=[],databaseReads={};
 const startedAt=Date.now(),start=performance.now();
 const trace=createHash('sha256').update(client).digest('hex').slice(0,20);
 let result;
 try{
  result=await batches.run({calls,databaseReads},work);
  return result.response;
 }finally{
  const end=performance.now();
  let apiCalls=0,slotWaitMs=0,upstreamMs=0;
  for(const call of calls){
   const stop=call.end??end;
   slotWaitMs+=(call.sent??stop)-call.start;
   if(call.sent!==null){
    apiCalls++;
    upstreamMs+=(call.headers??stop)-call.sent;
   }
  }
  const data=result?.data;
  const pending=(data?.loadingStatus?.checks||[]).filter(check=>!check.complete)
   .map(({name,checked,total})=>({name,checked,total}));
  const processedTags=data?.skillsets?.checked+(data?.skillsets?.unavailable||0);
  if(stage==='tags'&&processedTags<data?.sampleCount)
   pending.push({name:'Community user tags',checked:processedTags,total:data.sampleCount});
  console.info('Wrapped batch timing',JSON.stringify({
   trace,stage,startedAt:new Date(startedAt).toISOString(),elapsedMs:Math.round(end-start),
   outcome:!result?'error':data?.loadingStatus?.complete?'complete':'progress',
   databaseReads,apiCalls,slotWaitMs:Math.round(slotWaitMs),upstreamMs:Math.round(upstreamMs),pending
  }));
 }
}
