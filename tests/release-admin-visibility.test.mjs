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

test('an older cached counter cannot clear a site notice or undo a newer closure',()=>{
 const access=createReleaseAccess();
 access.update({owner:true,siteSettingsAt:20,notice:'Maintenance soon'});
 access.updateSite({siteSettingsAt:10,notice:''});
 assert.equal(access.state.notice,'Maintenance soon');
 access.updateSite({siteSettingsAt:30,seasonClosed:true,notice:'Goodbye'});
 access.updateSite({siteSettingsAt:20,seasonClosed:false,notice:''});
 assert.equal(access.state.seasonClosed,true);
 assert.equal(access.state.notice,'Goodbye');
 access.updateSite({siteSettingsAt:40,seasonClosed:false,notice:''});
 assert.equal(access.state.seasonClosed,false);
 assert.equal(access.state.notice,'');
});
