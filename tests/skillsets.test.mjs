import test from 'node:test';
import assert from 'node:assert/strict';
import {skillsetSummary,skillsetsMarkup} from '../src/skillsets.js';
import {createSkillsetEnricher} from '../netlify/functions/lib/skillset-tags.mjs';
const score=(id=10,set=1)=>({id,ended_at:'2026-05-01T00:00:00Z',beatmap:{id,beatmapset_id:set}});
const fixture={id:1,related_tags:[{id:1,name:'skillset/jumps',ruleset_id:0},{id:2,name:'skillset/streams',ruleset_id:null},{id:3,name:'skillset/tech',ruleset_id:3},{id:4,name:'theme/anime',ruleset_id:null}],beatmaps:[{id:10,mode:'osu',top_tag_ids:[{tag_id:1,count:5},{tag_id:2,count:4},{tag_id:3,count:3},{tag_id:4,count:6}]},{id:11,mode:'osu',top_tag_ids:[]},{id:12,mode:'mania',top_tag_ids:[{tag_id:3,count:4}]}]};
test('skillsets use exact difficulty and ruleset with cached set requests',async()=>{
 let requests=0;const enrich=createSkillsetEnricher({fetchImpl:async()=>{requests++;return Response.json(fixture);}});
 const result=await enrich([score(),score(11),score(99)],'osu','token');
 assert.equal(requests,1);assert.deepEqual(result[0].wrappedSkillsets.names,['skillset/jumps','skillset/streams']);
 assert.deepEqual(result[1].wrappedSkillsets,{status:'ready',mode:'osu',names:[]});assert.equal(result[2].wrappedSkillsets.status,'unavailable');
 assert.deepEqual((await enrich([score(12)],'mania','token'))[0].wrappedSkillsets.names,['skillset/tech']);assert.equal(requests,1);
 assert.equal((await enrich([score(10)],'mania','token'))[0].wrappedSkillsets.status,'unavailable');
});
test('skillset percentages use all selected scores, deduplicate tags and report incomplete coverage',()=>{
 const scores=[{wrappedSkillsets:{status:'ready',mode:'osu',names:['skillset/jumps','skillset/jumps','skillset/streams','ordinary']}},{wrappedSkillsets:{status:'ready',mode:'osu',names:[]}},{wrappedSkillsets:{status:'ready',mode:'mania',names:['skillset/tech']}},{}];
 const stats=skillsetSummary(scores,'osu');assert.equal(stats.checked,2);assert.equal(stats.tagged,1);assert.equal(stats.status,'partial');assert.equal(stats.rows[0].percentage,25);assert.equal(stats.rows[0].count,1);
 assert.match(skillsetsMarkup({skillsets:stats}),/1 of 4 selected scores/);assert.equal(skillsetSummary([{tags:'skillset/jumps'}]).rows.length,0);
});
test('tag enrichment failures preserve score data and uncached requests are bounded',async()=>{
 let requests=0;const enrich=createSkillsetEnricher({fetchImpl:async()=>{requests++;return new Response('',{status:503});}});
 const result=await enrich(Array.from({length:40},(_,i)=>score(i+1,i+1)),'osu','token');assert.equal(requests,24);assert.ok(result.every(s=>s.wrappedSkillsets.status==='unavailable'));
 const malformed=createSkillsetEnricher({fetchImpl:async()=>Response.json({id:1,beatmaps:fixture.beatmaps})});assert.equal((await malformed([score()],'osu','token'))[0].wrappedSkillsets.status,'unavailable');
});
test('old scores are not fetched and zero-vote tags do not count',async()=>{
 let requests=0;const enrich=createSkillsetEnricher({fetchImpl:async()=>{requests++;return Response.json({...fixture,beatmaps:[{id:10,mode:'osu',top_tag_ids:[{tag_id:1,count:0}]}]});}});
 await enrich([{...score(),ended_at:'2025-01-01'}],'osu','token');assert.equal(requests,0);
 const result=await enrich([score()],'osu','token');assert.deepEqual(result[0].wrappedSkillsets.names,[]);
});


test('summary filters and deduplicates eligible scores before ranking skillsets',async()=>{
 const {summarize}=await import('../src/summary.js');const tagged={...score(),pp:100,wrappedSkillsets:{status:'ready',mode:'osu',names:['skillset/jumps']}};
 const result=summarize({},[tagged,tagged,{...tagged,id:20,ended_at:'2025-01-01'}],'osu');assert.equal(result.skillsets.total,1);assert.equal(result.skillsets.rows[0].count,1);
});
test('skillset slide is conditional and both recap formats render its rankings',async()=>{
 const {experienceSlides}=await import('../src/experience.js');const {createRecap}=await import('../src/recap.js');
 const data={year:2026,mode:'osu',sampleCount:1,user:{id:0,username:'Player'},top:[],mappers:[],artists:[],months:[],skillsets:{total:1,checked:1,tagged:1,rows:[{name:'Jumps',count:1,percentage:100}]}};
 assert.ok(experienceSlides(data).some(s=>s.layout==='skillsets'));assert.ok(!experienceSlides({...data,skillsets:{total:1,rows:[]}}).some(s=>s.layout==='skillsets'));
 const labels=[];const ctx=new Proxy({createRadialGradient:()=>({addColorStop(){}}),measureText:s=>({width:String(s).length*6}),fillText:s=>labels.push(String(s))},{get:(target,key)=>target[key]||(()=>{})});
 const canvas={getContext:()=>ctx,toBlob:callback=>callback(new Blob(['png'],{type:'image/png'}))};
 const old={document:globalThis.document,Path2D:globalThis.Path2D,Image:globalThis.Image};
 globalThis.document={createElement:()=>canvas};globalThis.Path2D=class{};globalThis.Image=class{set src(value){if(value)queueMicrotask(()=>this.onerror?.());}};
 try{for(const layout of ['portrait','landscape']){labels.length=0;await createRecap(data,{layout});assert.ok(labels.includes('YOUR MAIN SKILLSETS'));assert.ok(labels.includes('Jumps'));assert.ok(labels.includes('100.0%'));}}finally{Object.assign(globalThis,old);}
});

test('dashboard includes every skillset in a five-row scrolling list while slides keep the top five',()=>{
 const data={skillsets:{total:10,checked:10,tagged:10,rows:Array.from({length:8},(_,i)=>({name:'Pattern '+i,count:1,percentage:10}))}};
 const dashboard=skillsetsMarkup(data);assert.equal((dashboard.match(/<li[ >]/g)||[]).length,8);assert.match(dashboard,/skillset-list-scroll/);assert.match(dashboard,/tabindex="0"/);
 const slide=skillsetsMarkup(data,{story:true});assert.equal((slide.match(/<li>/g)||[]).length,5);assert.ok(!slide.includes('skillset-list-scroll'));
 assert.ok(!skillsetsMarkup({skillsets:{...data.skillsets,rows:data.skillsets.rows.slice(0,5)}}).includes('skillset-list-scroll'));
});


test('skillset map lists include all matching selected difficulties and group repeat scores',async()=>{
 const {skillsetMapsMarkup}=await import('../src/skillsets.js');
 const tagged=(id,names)=>({beatmap:{id,version:'Extra'},beatmapset:{id:77,title:'Song <one>',artist:'Artist',creator:'Mapper'},wrappedSkillsets:{status:'ready',mode:'mania',names}});
 const stats=skillsetSummary([tagged(9,['skillset/tech','skillset/tech']),tagged(9,['skillset/tech']),tagged(10,['skillset/streams']),{...tagged(11,['skillset/tech']),wrappedSkillsets:{status:'ready',mode:'osu',names:['skillset/tech']}}],'mania');
 const row=stats.rows.find(row=>row.tag==='skillset/tech');assert.equal(row.count,2);assert.equal(row.maps.length,1);assert.equal(row.maps[0].count,2);
 const html=skillsetMapsMarkup(row,'mania');assert.match(html,/beatmapsets\/77#mania\/9/);assert.match(html,/Song &lt;one&gt;/);assert.ok(!html.includes('selected scores'));assert.ok(!html.includes('selected score</small>'));assert.ok(!html.includes('/10'));
 assert.match(skillsetsMarkup({skillsets:stats}),/data-skillset-maps="skillset\/tech"/);assert.ok(!skillsetsMarkup({skillsets:stats}).includes('View maps</button>'));assert.match(skillsetsMarkup({skillsets:stats}),/class="skillset-map-entry"/);assert.ok(!skillsetsMarkup({skillsets:stats},{story:true}).includes('data-skillset-maps'));
 assert.match(skillsetMapsMarkup({}),/not included/);
});
test('skillset map listings cover eligible scores beyond the top PP list',async()=>{
 const {summarize}=await import('../src/summary.js');
 const scores=Array.from({length:40},(_,i)=>({...score(i+1),pp:i===39?null:100-i,passed:true,accuracy:.99,wrappedSkillsets:{status:'ready',mode:'osu',names:['skillset/jumps']},beatmap:{id:i+1},beatmapset:{id:1,title:'Song'}}));
 const result=summarize({},scores,'osu');assert.equal(result.top.length,25);assert.equal(result.skillsets.rows[0].maps.length,40);assert.equal(result.skillsets.rows[0].count,40);
});


test('skillset searches preserve the selected game mode on stats and slides',()=>{
 for(const [mode,id] of [['osu',0],['taiko',1],['fruits',2],['mania',3]]){
  const data={mode,skillsets:{total:1,checked:1,tagged:1,rows:[{tag:'skillset/streams',name:'Streams',count:1,percentage:100,maps:[]}]}};
  for(const story of [false,true]){
   const html=skillsetsMarkup(data,{story});assert.ok(html.includes('&amp;m='+id+'"'));assert.ok(html.includes(encodeURIComponent('tag=""skillset/streams""')));
  }
 }
});

test('missing tag metadata is terminal, without treating an unavailable difficulty as checked',async()=>{
 const checked=new Map(),rows=[score(),score(99)];
 const enrich=createSkillsetEnricher({fetchImpl:async()=>Response.json(fixture)});
 const result=skillsetSummary(await enrich(rows,'osu','token',checked),'osu');
 assert.equal(result.checked,1);assert.equal(result.unavailable,1);assert.equal(result.tagged,1);
 assert.equal(result.rows[0].percentage,50);
});
test('real tag failures are bounded across workers and a later success within the budget wins',async()=>{
 const failures=new Map(),checked=new Map(),rows=[score(),score(10,2)];
 rows[1].beatmap.id=20;
 for(let attempt=1;attempt<=3;attempt++){
  const enrich=createSkillsetEnricher({fetchImpl:async url=>url.endsWith('/1')&&attempt===2?Response.json(fixture):new Response(null,{status:503})});
  const result=skillsetSummary(await enrich(rows,'osu','token',checked,failures),'osu');
  assert.equal(result.checked,attempt>=2?1:0);assert.equal(result.unavailable||0,attempt===3?1:0);
 }
});
