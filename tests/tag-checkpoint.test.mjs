import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createReviewQueue} from '../netlify/functions/lib/review-queue.mjs';
import {createSkillsetEnricher} from '../netlify/functions/lib/skillset-tags.mjs';

test('cold workers retain exact checked difficulties across retries and full generation',async t=>{
 let PGlite;
 try{({PGlite}=await import('@electric-sql/pglite'));}catch{t.skip('Optional local PostgreSQL engine unavailable');return;}
 const db=new PGlite();
 try{
  await db.exec(readFileSync(new URL('../scripts/sql/review-queue.sql',import.meta.url),'utf8'));
  const config=()=>({databaseUrl:'test',secret:'a-test-secret-with-at-least-32-characters',clientId:1});
  const queue=()=>createReviewQueue({config,query:async(_,sql,params)=>(await db.query(sql,params)).rows});
  const scores=Array.from({length:40},(_,i)=>({ended_at:'2026-11-01T00:00:00Z',beatmap:{id:i+1,beatmapset_id:i<33?1:2}}));
  const run=async(available,expectedCalls)=>{
   const worker=queue(),ticket=await worker.claim(42,'osu');
   assert.equal(ticket.status,'active');
   const checkpoint=await worker.readCheckpoint(ticket),checked=checkpoint.checkedTags,calls=[];
   const enrich=createSkillsetEnricher({fetchImpl:async url=>{
    const id=Number(url.split('/').at(-1));calls.push(id);
    if(!available.includes(id))return new Response(null,{status:503});
    const beatmaps=scores.filter(s=>s.beatmap.beatmapset_id===id).map(({beatmap})=>({id:beatmap.id,mode:'osu',top_tag_ids:beatmap.id%2?[{tag_id:1,count:1}]:[]}));
    return Response.json({id,related_tags:[{id:1,name:'skillset/jumps',ruleset_id:0}],beatmaps});
   }});
   const selected=await enrich(scores,'osu','token',checked);
   assert.deepEqual(calls,expectedCalls);
   for(const {beatmap,wrappedSkillsets} of selected.filter(s=>s.wrappedSkillsets.status==='ready'))
    assert.deepEqual(wrappedSkillsets.names,beatmap.id%2?['skillset/jumps']:[]);
   await worker.release(ticket,null,checkpoint);
   return checked.size;
  };
  assert.equal(await run([1],[1,2]),33);
  assert.equal(await run([], [2]),33);
  assert.equal(await run([2],[2]),40);
  assert.equal(await run([],[]),40);
  const worker=queue(),ticket=await worker.claim(42,'osu');
  await worker.release(ticket,{loadingStatus:{complete:true},favoriteScoreMaps:{mappers:[],artists:[]}});
  assert.equal((await worker.claim(42,'osu')).status,'complete');
  await worker.refresh(42,'osu');
  assert.equal((await worker.readCheckpoint(await worker.claim(42,'osu'))).checkedTags.size,0);
 }finally{await db.close();}
});

import {encryptReview} from '../netlify/functions/lib/review-storage.mjs';
import {createBeatmapAttributeEnricher} from '../netlify/functions/lib/beatmap-attributes.mjs';

test('attribute batches resume at 114/143 across workers and retain successful and unsupported results',async t=>{
 let PGlite;
 try{({PGlite}=await import('@electric-sql/pglite'));}catch{t.skip('Optional local PostgreSQL engine unavailable');return;}
 const db=new PGlite();
 try{
  await db.exec(readFileSync(new URL('../scripts/sql/review-queue.sql',import.meta.url),'utf8'));
  const config=()=>({databaseUrl:'test',secret:'test-checkpoint-secret-with-32-characters',clientId:1});
  const queue=()=>createReviewQueue({config,query:async(_,sql,params)=>(await db.query(sql,params)).rows});
  const scores=Array.from({length:143},(_,i)=>({id:i+1,ended_at:'2026-11-01T00:00:00Z',beatmap:{id:i+1},mods:['HD']}));
  const setup=queue(),ticket=await setup.claim(42,'osu');
  const old=encryptReview({checkedTags:[['1:osu',[]]]},config().secret);
  await db.query('UPDATE wrapped_review_jobs SET result=$1 WHERE job_key=$2',[old,ticket.job]);
  await setup.release(ticket,null);
  async function batch(limit,expectedBefore,expectedAfter){
   const worker=queue(),ticket=await worker.claim(42,'osu');
   const checkpoint=await worker.readCheckpoint(ticket);
   assert.equal(checkpoint.checkedAttributes.size,expectedBefore);
   assert.deepEqual(checkpoint.checkedTags.get('1:osu'),[]);
   const calls=[];
   const enrich=createBeatmapAttributeEnricher({fetchImpl:async url=>{
    const id=Number(url.split('/').at(-2));calls.push(id);
    if(id>limit)return new Response(null,{status:503});
    if(id===2)return new Response(null,{status:404});
    return Response.json({attributes:{star_rating:id/10}});
   }});
   const result=await enrich(scores,'osu','token',checkpoint.checkedAttributes);
   assert.equal(result.progress.checked,expectedAfter);
   assert.equal(result.complete,expectedAfter===143);
   assert.ok(calls.every(id=>id>expectedBefore));
   assert.equal(result[1].wrappedAttributes,undefined);
   for(const row of result.slice(0,expectedAfter).filter(s=>s.id!==2))assert.equal(row.wrappedAttributes.star_rating,row.id/10);
   await worker.release(ticket,null,checkpoint);
  }
  for(const before of [0,24,48,72])await batch(114,before,before+24);
  await batch(114,96,114);
  await batch(114,114,114);
  await batch(143,114,138);
  await batch(143,138,143);
  await batch(143,143,143);
 }finally{await db.close();}
});
