import {updateReleaseAccess} from './release-state.js';
const releaseAt=Date.parse('2026-11-29T00:00:00Z');
const root=document.querySelector('#app');let timer,offset=0,checking=false,lastCheck=0;
function loading(){
 root.innerHTML='<main class="release-screen release-loading"><section class="release-card" role="status" aria-live="polite" aria-busy="true"><span class="spinner" aria-hidden="true"></span><p>Loading osu! Wrapped...</p><p class="release-message"></p></section></main>';
}
function countdown(){
 root.innerHTML='<main class="release-screen"><div class="release-orbit" aria-hidden="true"></div><section class="release-card"><span class="eyebrow">YOUR YEAR IN RHYTHM</span><h1><span class="release-osu">osu!</span> Wrapped <span>2026</span></h1><p class="release-intro">Your year. One more countdown.</p><div class="release-clock" role="timer" aria-label="Time until release">'+['Days','Hours','Minutes','Seconds'].map((label,i)=>'<div><strong data-count="'+i+'">00</strong><span>'+label+'</span></div>').join('')+'</div><p class="release-date">November 29, 2026 &middot; 00:00 UTC</p><p class="release-message" role="status"></p><a class="release-admin" href="/api/auth/login">If you&#39;re an admin, login here.</a></section></main>';
 if(new URLSearchParams(location.search).get('error')==='busy')message('Sign-in is temporarily busy. Please wait a moment and connect again.');
 if(new URLSearchParams(location.search).get('error')==='admin')message('This account does not have early access. See you at release!');
}
function seasonClosed(){
 root.innerHTML=`<main class="release-screen release-goodbye"><section class="release-card">
  <span class="release-wave" aria-hidden="true">👋</span>
  <h1>See you next time!</h1>
  <p>osu! Wrapped 2026 has concluded. Thank you to everyone who tried it and shared their Wrapped.</p>
  <p>This was the first web app I’ve shipped to an audience this size. I learned a lot, and if I make a 2027 edition, I hope to put those lessons to good use.</p>
  <p>In the meantime, look forward to the official osu! Wrapped 2026!</p>
  <p>For the nerds, you can still run osu! Wrapped 2026 locally by cloning the <a class="release-repo-link" href="https://github.com/ronaldonater/osu-Wrapped">GitHub repository</a>.</p>
  <a class="release-admin" href="/api/auth/login">Admin sign-in</a>
 </section></main>`;
 clearInterval(timer);
 document.removeEventListener('visibilitychange',visible);
}
function maintenance(status){
 if(!root.querySelector('.release-maintenance')){
  root.innerHTML='<main class="release-screen release-maintenance"><section class="release-card"><h1>osu! Wrapped is under maintenance</h1><p class="release-message" role="status"></p><a class="release-admin" href="/api/auth/login">Admin sign-in</a></section></main>';
 }
 message(status.notice||'osu! Wrapped will be briefly unavailable for scheduled maintenance. Please check back soon.');
}
function message(text){root.querySelector('.release-message').textContent=text;}
function tick(){
 const seconds=Math.max(0,Math.ceil((releaseAt-Date.now()-offset)/1000));
 const values=[Math.floor(seconds/86400),Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60];
 root.querySelectorAll('[data-count]').forEach((node,i)=>node.textContent=String(values[i]).padStart(2,'0'));
 if(Date.now()-lastCheck>=(root.querySelector('.release-maintenance')?60000:!seconds?15000:30000))check();
}
async function check(){
 if(checking)return;checking=true;lastCheck=Date.now();
 try{
  const response=await fetch('/api/release',{cache:'no-store',credentials:'same-origin'});
  if(!response.ok)throw Error('Release status unavailable');
  const status=await response.json();
  if(!Number.isFinite(status.serverNow)||status.releaseAt!=='2026-11-29T00:00:00.000Z')throw Error('Invalid release status');
  offset=status.serverNow-Date.now();
  if(status.allowed===true){
   // Visitors admitted by the temporary override return to the countdown when it is restored.
   if(status.publicAccess===true&&!status.admin&&status.serverNow<releaseAt){
    const accessTimer=setInterval(async()=>{if(document.hidden)return;try{const response=await fetch('/api/release',{cache:'no-store',credentials:'same-origin'});if(!response.ok)return;const current=await response.json();if(current.allowed===false){clearInterval(accessTimer);location.reload();}else if(current.serverNow>=releaseAt)clearInterval(accessTimer);}catch{}},30000);
   }
   updateReleaseAccess(status);clearInterval(timer);document.removeEventListener('visibilitychange',visible);await import('./main.js');return;}
  if(status.seasonClosed===true){seasonClosed();return;}
  if(status.maintenance===true){maintenance(status);return;}
  if(!root.querySelector('.release-clock'))countdown();
  tick();
 }catch{message('Unable to check release access. Retrying shortly.');}
 finally{checking=false;}
}
function visible(){if(!document.hidden)check();}
loading();timer=setInterval(tick,1000);check();document.addEventListener('visibilitychange',visible);
