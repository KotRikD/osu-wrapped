import test from 'node:test';
import assert from 'node:assert/strict';
import {createReleaseAccess} from '../src/release-state.js';
const releaseAt='2026-11-29T00:00:00Z',release=Date.parse(releaseAt);
test('owner admin UI stays available after release and is hidden for other users',()=>{
 const access=createReleaseAccess();
 access.update({owner:true,releaseAt,serverNow:release-5000});assert.equal(access.state.owner,true);
 access.update({owner:true,scheduledRelease:true,releaseAt,serverNow:release+5000});
 assert.equal(access.state.owner,true);
 assert.equal(access.state.scheduledRelease,true);
 access.update({owner:false,scheduledRelease:true,releaseAt,serverNow:release+5000});
 assert.equal(access.state.owner,false);
});

test('temporary public access preserves owner controls before the scheduled release',()=>{
 const access=createReleaseAccess({schedule:()=>1,cancel:()=>{}});
 access.update({owner:true,publicAccess:true,releaseAt,serverNow:release-5000});assert.equal(access.state.owner,true);
 access.update({owner:false,publicAccess:true,releaseAt,serverNow:release-5000});assert.equal(access.state.owner,false);
});

test('navbar renders and wires the owner-only admin control',async()=>{
 const {readFile}=await import('node:fs/promises');
 const source=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
 assert.ok(source.includes("${releaseAccess.owner?'<button"));
 assert.ok(source.includes('data-admin aria-haspopup="dialog">Admin</button>'));
 assert.ok(source.includes("querySelector('[data-admin]')?.addEventListener"));
});
