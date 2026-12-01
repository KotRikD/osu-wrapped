import {osuFetch} from './osu-api.mjs';
import {imageBytes} from './hardening.mjs';
const difficultyKey=(score,mode)=>(score.beatmap?.id??score.beatmap_id)+':'+mode;
export function restoreSkillsets(scores,mode,checked){
 return scores.map(score=>{
  const names=checked.get(difficultyKey(score,mode));
  if(names===null)return {...score,wrappedSkillsets:{status:'unavailable',mode,names:[],final:true}};
  return names?{...score,wrappedSkillsets:{status:'ready',mode,names}}:score;
 });
}
export function createSkillsetEnricher({fetchImpl=osuFetch,now=()=>Date.now()}={}){
 const cache=new Map(),pending=new Map();
 return async function enrich(scores,mode,token,checked=new Map(),failures=new Map()){
  const modes={osu:0,taiko:1,fruits:2,mania:3};
  const setOf=s=>s.beatmapset?.id??s.beatmap?.beatmapset_id;
  const selected=scores.filter(s=>new Date(s.ended_at||s.created_at).getUTCFullYear()===2026).slice(0,200);
  for(const score of selected){
   const id=setOf(score),difficulty=score.beatmap?.id??score.beatmap_id;
   if(!Number.isSafeInteger(id)||id<=0||!Number.isSafeInteger(difficulty)||difficulty<=0)checked.set(difficultyKey(score,mode),null);
  }
  const ids=[...new Set(selected.filter(score=>!checked.has(difficultyKey(score,mode))).map(setOf).filter(id=>Number.isSafeInteger(id)&&id>0))];
  const failed=new Set(),results=new Map(),signal=AbortSignal.timeout(4000);let cursor=0,misses=0,rateLimited=false;
  for(const id of ids){const stored=cache.get(id);if(stored?.until>now())results.set(id,stored.value);}
  await Promise.all(Array.from({length:Math.min(4,ids.length)},async()=>{
   while(cursor<ids.length&&!signal.aborted&&!rateLimited){const index=cursor++,id=ids[index],cached=cache.get(id);if(cached?.until>now()){results.set(id,cached.value);if(cached.failures>=3)failed.add(id);continue;}
    if(!pending.has(id)){if(misses++>=24)continue;
     const task=(async()=>{try{
      const response=await fetchImpl('https://osu.ppy.sh/api/v2/beatmapsets/'+id,{headers:{Authorization:'Bearer '+token,Accept:'application/json','x-api-version':'20220705'},signal,redirect:'error'});
      if(response.status===429)rateLimited=true;if(response.status===404)return new Map(selected.filter(score=>setOf(score)===id).map(score=>[(score.beatmap?.id??score.beatmap_id)+':'+mode,[]]));if(!response.ok)return null;
      const data=JSON.parse((await imageBytes(response,1024*1024)).toString('utf8'));
      if(data.id!==id||!Array.isArray(data.related_tags)||!Array.isArray(data.beatmaps))return null;
      const catalogue=new Map(data.related_tags.filter(tag=>Number.isSafeInteger(tag.id)&&typeof tag.name==='string').map(tag=>[tag.id,tag]));
      const maps=new Map();for(const map of [...data.beatmaps,...(Array.isArray(data.converts)?data.converts:[])]){
       if(!Number.isSafeInteger(map.id)||!Array.isArray(map.top_tag_ids))continue;
       const tags=map.top_tag_ids.filter(row=>Number.isSafeInteger(row.tag_id)&&Number.isFinite(row.count)&&row.count>0).map(row=>catalogue.get(row.tag_id));
       if(tags.some(tag=>!tag))continue;
       for(const [modeName,ruleId] of Object.entries(modes)){
        // Native tags are never reinterpreted as skillsets for converted modes.
        if(map.mode!==modeName)continue;
        maps.set(map.id+':'+modeName,tags.filter(tag=>(tag.ruleset_id===null||tag.ruleset_id===ruleId)&&/^skillset\/[a-z][a-z0-9_-]{0,50}$/.test(tag.name)).map(tag=>tag.name));
       }
      }return maps;
     }catch{return null;}})().then(value=>{if(!value&&signal.aborted)return value;cache.set(id,{value,until:now()+(value?21600000:60000)});if(cache.size>512)cache.delete(cache.keys().next().value);return value;}).finally(()=>pending.delete(id));pending.set(id,task);
    }
    const result=await pending.get(id);
    results.set(id,result);
    if(!result&&(!signal.aborted||index===0)){
     const attempts=Math.max(failures.get(id)||0,cached?.failures||0)+1;
     failures.set(id,attempts);
     cache.set(id,{value:null,until:now()+5000,failures:attempts});
     if(cache.size>512)cache.delete(cache.keys().next().value);
     if(attempts>=3){failed.add(id);console.warn('Wrapped community tags unavailable',{beatmapsetId:id,mode,attempts});}
    }
   }
  }));
  for(const score of selected){
   const key=difficultyKey(score,mode);
   if(checked.has(key))continue;
   const id=setOf(score),maps=results.get(id);
   // A valid response can omit a difficulty, its converted ruleset, or its tag metadata.
   if(maps)checked.set(key,maps.get(key)??null);
   else if(failed.has(id))checked.set(key,null);
  }
  return restoreSkillsets(scores.map(score=>({...score,wrappedSkillsets:{status:'unavailable',mode,names:[]}})),mode,checked);
 };
}
export const enrichSkillsetTags=createSkillsetEnricher();
