import test from 'node:test';
import assert from 'node:assert/strict';
import {createMapDateEnricher} from '../netlify/functions/lib/map-clubs.mjs';
import {summarize} from '../src/summary.js';
const score=(id,year=2026)=>({id,ended_at:year+'-04-01T00:00:00Z',passed:true,pp:200-id,accuracy:.97,mods:['DT'],beatmapset:{id,creator:'Mapper',artist:'Artist'}});
test('date enrichment uses the full eligible sample, caches, and preserves supplied dates without mutating scores',async()=>{
 const requests=[];const enrich=createMapDateEnricher({fetchImpl:async(url,options)=>{requests.push(url);assert.equal(options.headers.Authorization,'Bearer private');const id=Number(url.split('/').pop());return Response.json({id,ranked_date:'2010-01-01T00:00:00Z'});}});
 const rows=Array.from({length:30},(_,i)=>score(i+1));rows.push(score(99,2025));rows[0].beatmapset.ranked_date='2026-01-01T00:00:00Z';
 const result=await enrich(rows,'private');assert.equal(requests.length,29);assert.equal(result[0].beatmapset.ranked_date,'2026-01-01T00:00:00Z');assert.equal(result[1].beatmapset.ranked_date,'2010-01-01T00:00:00Z');assert.equal(rows[1].beatmapset.ranked_date,undefined);await enrich(rows,'private');assert.equal(requests.length,29);assert.ok(summarize({},result,'osu').club.matches.some(row=>row.id==='timecapsule'));
});
test('failed and mismatched map lookups do not infer a ranked year or break a review',async()=>{
 const enrich=createMapDateEnricher({fetchImpl:async url=>Number(url.split('/').pop())===1?Response.json({id:999,ranked_date:'2010-01-01T00:00:00Z'}):new Response('unavailable',{status:503})});
 const result=await enrich([score(1),score(2)],'private');assert.ok(result.every(row=>row.beatmapset.ranked_date===null));assert.ok(!summarize({},result,'osu').club.matches.some(row=>['timecapsule','class2026','crowdfavorites'].includes(row.id)));
});

test('ranked dates resume on cold workers and an unavailable mapset cannot block completion',async()=>{
 let clock=0;const calls=[];
 const fetchImpl=async url=>{
  const id=Number(url.split('/').pop());calls.push(id);
  return id===2?new Response(null,{status:503}):Response.json({id,ranked_date:'2010-01-01'});
 };
 let dates=new Map(),result;
 for(let attempt=1;attempt<=3;attempt++){
  result=await createMapDateEnricher({fetchImpl,now:()=>clock})([score(1),score(2)],'token',dates);
  assert.equal(result.complete,attempt===3);
  dates=new Map(JSON.parse(JSON.stringify([...dates])));clock+=6000;
 }
 assert.deepEqual(calls,[1,2,2,2]);assert.equal(result.progress.unavailableCount,1);
 assert.equal(result[0].beatmapset.ranked_date,'2010-01-01');assert.equal(result[1].beatmapset.ranked_date,null);
});
