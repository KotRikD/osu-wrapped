import {osuFetch} from './osu-api.mjs';
import {imageBytes} from './hardening.mjs';
export function createMapDateEnricher({fetchImpl=osuFetch,now=()=>Date.now()}={}){
 const cache=new Map();
 return async function enrichMapDates(scores,token,dates=new Map()){
  const eligible=scores.filter(score=>new Date(score.ended_at||score.created_at).getUTCFullYear()===2026);
  const seen=new Set(),selected=eligible.filter(score=>{const id=String(score.id);if(seen.has(id))return false;seen.add(id);return true;}).slice(0,200);
  const idOf=score=>score.beatmapset?.id??score.beatmap?.beatmapset_id;
  const ids=[...new Set(selected.filter(score=>!Object.hasOwn(score.beatmapset||{},'ranked_date')).map(idOf))].filter(id=>Number.isSafeInteger(id)&&id>0);
  if(!ids.length)return scores;
  const pending=[];
  for(const id of ids){
   if(dates.get(id)?.done)continue;
   const stored=cache.get(id);
   if(stored?.expires>now()){
    if(stored.entry.done){dates.set(id,stored.entry);continue;}
    if(!dates.has(id))dates.set(id,stored.entry);
   }
   if((dates.get(id)?.retryAt||0)<=now())pending.push(id);
  }
  const signal=AbortSignal.timeout(3000);
  let cursor=0;
  async function work(){
   while(cursor<pending.length&&!signal.aborted){
    const index=cursor++,id=pending[index];
    let entry,reason='request failed';
    try{
     const response=await fetchImpl('https://osu.ppy.sh/api/v2/beatmapsets/'+id,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal});
     reason='HTTP '+response.status;
     if([400,404].includes(response.status))entry={done:true,date:null};
     else if(response.ok){
      reason='unreadable mapset';
      const row=JSON.parse((await imageBytes(response,1024*1024)).toString('utf8'));
      if(row.id===id)entry={done:true,date:typeof row.ranked_date==='string'&&Number.isFinite(Date.parse(row.ranked_date))?row.ranked_date:null};
     }
    }catch(error){if(signal.aborted)reason='batch timeout';}
    if(!entry){
     // Later workers can time out behind the scheduler without getting an API slot.
     // Charge a timed-out attempt only to the first lookup in the batch.
     if(signal.aborted&&index!==0)continue;
     const attempts=(dates.get(id)?.attempts||0)+1;
     if(attempts>=3){
      entry={done:true,date:null,unavailable:true};
      console.warn('Wrapped ranked date unavailable',{beatmapsetId:id,attempts,reason});
     }else entry={attempts,retryAt:now()+5000};
    }
    dates.set(id,entry);
    if(cache.size>=512&&!cache.has(id))cache.delete(cache.keys().next().value);
    cache.set(id,{entry,expires:now()+(entry.done&&!entry.unavailable?86400000:60000)});
   }
  }
  await Promise.all(Array.from({length:Math.min(4,pending.length)},work));
  const enriched=scores.map(score=>{
   if(Object.hasOwn(score.beatmapset||{},'ranked_date'))return score;
   const entry=dates.get(idOf(score));
   return entry?{...score,beatmapset:{...score.beatmapset,ranked_date:entry.date??null}}:score;
  });
  const remaining=ids.filter(id=>!dates.get(id)?.done);
  const unavailableCount=ids.filter(id=>dates.get(id)?.unavailable).length;
  const retryAfterMs=remaining.length?Math.max(1100,Math.min(...remaining.map(id=>(dates.get(id)?.retryAt||0)-now()))):0;
  return Object.defineProperties(enriched,{complete:{value:!remaining.length},progress:{value:{checked:ids.length-remaining.length,total:ids.length,unavailableCount,retryAfterMs}}});
 };
}
export const enrichMapDates=createMapDateEnricher();
