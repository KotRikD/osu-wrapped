import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createReviewQueue} from '../netlify/functions/lib/review-queue.mjs';

test('contended queue keeps advancing work and releases stalled or backing-off work between batches',async t=>{
 let PGlite;
 try{({PGlite}=await import('@electric-sql/pglite'));}catch{t.skip('Optional PostgreSQL engine unavailable');return;}
 const db=new PGlite();
 try{
  await db.exec(readFileSync(new URL('../scripts/sql/review-queue.sql',import.meta.url),'utf8'));
  const queue=createReviewQueue({config:()=>({databaseUrl:'test',secret:'test-queue-secret-with-32-characters',clientId:1}),
   query:async(_,sql,args)=>(await db.query(sql,args)).rows});
  const claim=id=>queue.claim(id,'osu');
  const tags=checked=>({loadStage:'tags',sampleCount:122,skillsets:{checked}});
  const details=(checked,retryAfterMs=1100)=>({loadingStatus:{checks:[{name:'Ranked dates',checked}],retryAfterMs}});
  let active=await claim(1);
  assert.equal((await claim(2)).status,'queued');
  const ageTurn=()=>db.query("UPDATE wrapped_review_jobs SET admitted_at=now()-interval '4 minutes', last_progress_at=now()-interval '100 seconds' WHERE state='active'");
  for(const data of [tags(13),tags(89),details(40),details(43)]){
   await ageTurn();
   assert.equal((await claim(2)).status,'queued'); // Work lock is still held.
   await queue.release(active,data);
   assert.equal((await claim(2)).status,'queued');
   active=await claim(1);
   assert.equal(active.status,'active');
  }
  // A lower count is not progress, and cannot extend the idle deadline.
  await ageTurn();
  await queue.release(active,details(42));
  active=await claim(2);
  assert.equal(active.status,'active');
  assert.equal((await claim(1)).status,'queued');
  await queue.release(active,details(1,60000));
  active=await claim(1);
  assert.equal(active.status,'active');
  assert.equal(active.progress['Ranked dates'],43);
  await queue.release(active,tags(89)); // No new tags; client will wait a minute.
  assert.equal((await claim(2)).status,'active');
 }finally{await db.close();}
});
