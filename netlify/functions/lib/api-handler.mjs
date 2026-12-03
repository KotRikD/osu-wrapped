import {siteSettings,publicSiteSettings,pausedMessage,closedMessage,defaultSiteSettings} from './site-settings.mjs';
import {enrichMapperCredits} from './mapper-credits.mjs';
import {releaseSettings} from './release-settings.mjs';
import {reviewQueue} from './review-queue.mjs';
import {timeBatch} from './batch-timing.mjs';
import {reviewCore} from './review-core.mjs';
import {osuFetch} from './osu-api.mjs';
import {enrichSkillsetTags,restoreSkillsets} from './skillset-tags.mjs';
import {adminAllowlist} from './admin-allowlist.mjs';
import {RELEASE_AT,releaseOpen,isReleaseAdmin} from './release-gate.mjs';
import {enrichBeatmapAttributes} from './beatmap-attributes.mjs';
import {recordMappingClubCommunity,readMappingCounts} from './mapping-community.mjs';
import {assignMappingClub} from '../../../src/mapping-clubs.js';
import {mappingStats} from './mapping-stats.mjs';
import {enrichMapDates} from './map-clubs.mjs';
import {recordClubCommunity,readPlaystyleCounts} from './club-community.mjs';
import {globalStats} from './global-stats.mjs';
import {rarestMedal} from './medals.mjs';
import {artistImage} from './artist-images.mjs';
import {imageBytes,callbackUrl,sessionValid,stateValid} from './hardening.mjs';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {seal,unseal,cookie,cookies} from './security.mjs';
import {skillsetSummary} from '../../../src/skillsets.js';
import {beatmapAverages} from '../../../src/beatmap-averages.js';
import {summarize} from '../../../src/summary.js';
const json=(statusCode,body,extra={})=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...extra},body:JSON.stringify(body)});
const redirect=(to,setCookies=[])=>({statusCode:302,headers:{Location:to,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'},multiValueHeaders:{'Set-Cookie':setCookies},body:''});
async function osu(path,token,fresh=false,signin=false){const res=await osuFetch(`https://osu.ppy.sh/api/v2${path}`,{...(fresh?{cache:'reload'}:{}),headers:{Authorization:`Bearer ${token}`,Accept:'application/json','x-api-version':'20220705'},signin,operation:signin?'sign-in profile lookup':path.startsWith('/me')?'profile':path.includes('/scores/best')?'best scores':'osu API'});if(!res.ok){if(res.status===404&&/^\/users\/[^/]+(?:\/(?:osu|taiko|fruits|mania))?(?:\?key=username)?$/.test(path))throw Object.assign(Error('That osu! player could not be found.'),{status:400});const error=new Error((res.status===429||res.status===503)?'osu! is busy. Please wait a minute and try again.':'Unable to retrieve osu! data. Please try signing in again.');error.status=res.status===401?401:res.status===429?429:res.status===503?503:502;throw error;}return res.json();}
async function updateCompletedCommunities(review,readOnly=false){
 const config={databaseUrl:process.env.DATABASE_URL,trackingSecret:process.env.CLUB_TRACKING_SECRET};
 const [playstyle,mapping]=await Promise.all([
  readOnly ? (review.club?.id ? readPlaystyleCounts(config.databaseUrl,review.year,review.mode) : null)
   : review.clubCommunity && review.clubCommunity.status!=='unavailable'
   ? readPlaystyleCounts(config.databaseUrl,review.year,review.mode)
   : recordClubCommunity(review,config),
  readOnly ? (assignMappingClub(review.mapping) ? readMappingCounts(config.databaseUrl,review.year,'all') : null)
   : review.mapping?.community && review.mapping.community.status!=='unavailable'
   ? readMappingCounts(config.databaseUrl,review.year,'all')
   : recordMappingClubCommunity(review,review.mapping,config)
 ]);
 if(playstyle && (playstyle.status!=='unavailable'||!review.clubCommunity))review.clubCommunity=playstyle;
 if(mapping && (mapping.status!=='unavailable'||!review.mapping.community))review.mapping.community=mapping;
}
export async function handler(event,{now=Date.now}={}){
 const result=await handleRequest(event,now);
 if(event.httpMethod==='GET'&&event.path.endsWith('/auth/callback')){
  console.info('Wrapped sign-in callback',{outcome:result.headers.Location?.includes('connected=1')?'connected':'unsuccessful'});
 }
 if(!releaseOpen(now()))result.headers={...result.headers,'Cache-Control':'no-store','Netlify-CDN-Cache-Control':'no-store'};
 return result;
}
async function handleRequest(event,now){
 const path=event.path.replace(/^\/.netlify\/functions\/api(?=\/|$)/,'/api');
 try{
 const jar=cookies(event);
 const allowedMethods=['/api/admin/users','/api/admin/release','/api/admin/site'].includes(path)?['GET','POST']:['/api/auth/logout','/api/wrapped/depart','/api/wrapped/refresh'].includes(path)?['POST']:['GET'];
 if(!allowedMethods.includes(event.httpMethod))return json(405,{error:'Method not allowed'},{Allow:allowedMethods.join(', ')});
 if(path!=='/api/auth/callback' && event.headers['sec-fetch-site']==='cross-site' && event.headers['sec-fetch-mode']!=='navigate')return json(403,{error:'Cross-site request denied'});
 const releaseStatus=await releaseSettings.status(process.env.DATABASE_URL,now());
 const released=releaseStatus.publicAccess;
 const releaseSession=unseal(jar.ow_session||'');
 let admin=false,verifiedId=null;
 async function identity(){
  if(!sessionValid(releaseSession))return null;
  if(verifiedId!==null)return verifiedId;
  const user=Number.isSafeInteger(releaseSession.userId)?{id:releaseSession.userId}:await osu('/me',releaseSession.token);
  verifiedId=Number.isSafeInteger(user?.id)&&user.id>0?user.id:null;return verifiedId;
 }
 async function verifyAdmin(){return adminAllowlist.has(await identity(),process.env.DATABASE_URL);}
 const siteUrl=process.env.DATABASE_URL;
 const site=()=>siteSettings.status(siteUrl);
 const closedError=()=>json(423,{error:closedMessage});
 const maintenanceError=settings=>json(423,{error:settings.noticeEnabled?settings.message:defaultSiteSettings.message});
 if(path==='/api/admin/site'){
  if(!sessionValid(releaseSession))return json(401,{error:'Sign in as ronaldonater to manage the site.'});
  if(!isReleaseAdmin({id:await identity()}))return json(403,{error:'Only ronaldonater can manage the site.'});
  if(!siteUrl)return json(503,{error:'Site settings storage is unavailable. Run scripts/sql/site-settings.sql in Neon.'});
  if(event.httpMethod==='POST'&&event.headers.origin!==callbackUrl(process.env.OSU_REDIRECT_URI).origin)return json(403,{error:'Invalid origin'});
  let changes;
  if(event.httpMethod==='POST'){
   try{if(event.isBase64Encoded||!event.body||event.body.length>4096)throw Error();changes=JSON.parse(event.body);}
   catch{return json(400,{error:'Invalid site settings.'});}
  }
  try{
   return json(200,event.httpMethod==='POST'?await siteSettings.save(siteUrl,changes):await siteSettings.status(siteUrl,{fresh:true}));
  }catch(error){return json(error.status||503,{error:error.status?error.message:'Site settings are unavailable. Run scripts/sql/site-settings.sql in Neon and check the connection.'});}
 }
 if(path==='/api/wrapped/count'){
  const [count,settings]=await Promise.all([reviewQueue.generatedCount(),site()]);
  const body={count:Number.isSafeInteger(count)&&count>=0?count:null,...publicSiteSettings(settings)};
  if(body.count===null)return json(200,body);
  return json(200,body,{
   'Cache-Control':'public, max-age=30, stale-while-revalidate=30',
   'Netlify-CDN-Cache-Control':'public, durable, max-age=30, stale-while-revalidate=60'
  });
 }
 if(path==='/api/admin/release'){
  if(!sessionValid(releaseSession))return json(401,{error:'Sign in as ronaldonater to manage release access.'});
  if(!isReleaseAdmin({id:await identity()}))return json(403,{error:'Only ronaldonater can change release access.'});
  if(event.httpMethod==='POST'){
   let expectedOrigin;try{expectedOrigin=callbackUrl(process.env.OSU_REDIRECT_URI).origin;}catch{return json(503,{error:'Countdown controls are not configured correctly. Check the OSU_REDIRECT_URI environment variable.'});}
   if(event.headers.origin!==expectedOrigin)return json(403,{error:'Invalid origin'});
   if(releaseOpen(now()))return json(409,{error:'The scheduled release has passed. Public access is now automatic.'});
   const action=event.queryStringParameters?.action;
   if(!['open','restore'].includes(action))return json(400,{error:'Invalid release action.'});
   try{await releaseSettings.set(process.env.DATABASE_URL,action==='open');}catch(error){return json(error.status||503,{error:error.status?error.message:'Unable to save countdown settings. Please try again shortly.'});}
  }
  return json(200,await releaseSettings.status(process.env.DATABASE_URL,now()));
 }
 if(path==='/api/admin/users'){
  if(!sessionValid(releaseSession))return json(401,{error:'Sign in as ronaldonater to manage admins.'});
  if(!isReleaseAdmin({id:await identity()}))return json(403,{error:'Only ronaldonater can manage admins.'});
  if(event.httpMethod==='POST'){
   const expected=callbackUrl(process.env.OSU_REDIRECT_URI).origin;
   if(event.headers.origin!==expected)return json(403,{error:'Invalid origin'});
   const query=event.queryStringParameters||{},value=typeof query.user==='string'?query.user.trim():'';
   if(!value||value.length>32)return json(400,{error:'Enter a valid osu! username or user ID.'});
   if(query.action==='add'){
    const user=await osu('/users/'+encodeURIComponent(value)+(/^[1-9]\d*$/.test(value)?'?key=id':'?key=username'),releaseSession.token);
    await adminAllowlist.add(user,process.env.DATABASE_URL);
   }else if(query.action==='remove'){
    if(!/^[1-9]\d*$/.test(value))return json(400,{error:'Invalid user ID.'});
    await adminAllowlist.remove(Number(value),process.env.DATABASE_URL);
   }else return json(400,{error:'Invalid admin action.'});
  }
  const rows=await adminAllowlist.list(process.env.DATABASE_URL);
  return json(200,{users:[{id:7933825,username:'ronaldonater',owner:true},...rows.filter(row=>Number(row.user_id)!==7933825).map(row=>({id:Number(row.user_id),username:row.username,addedAt:row.added_at,owner:false}))]});
 }
 if(path==='/api/release'){
  try{admin=await verifyAdmin();}catch(error){if(!released)throw error;}
  const owner=admin&&isReleaseAdmin({id:verifiedId});
  const extra=admin&&!releaseSession.userId?{'Set-Cookie':cookie('ow_session',seal({...releaseSession,userId:verifiedId}),Math.max(1,Math.floor((releaseSession.exp-Date.now())/1000)))}:{};
  const settings=await site();
  return json(200,{allowed:settings.maintenance||settings.seasonClosed?owner:released||admin,authenticated:sessionValid(releaseSession),admin,owner,...releaseStatus,...publicSiteSettings(settings),releaseAt:RELEASE_AT,serverNow:now()},extra);
 }
 if(!released&&!['/api/auth/login','/api/auth/callback','/api/auth/logout'].includes(path)){
  admin=await verifyAdmin();
  if(!admin)return json(423,{error:'osu! Wrapped opens on November 29, 2026 at 00:00 UTC.',releaseAt:RELEASE_AT});
 }
 if(path==='/api/global'){const result=await globalStats(event.queryStringParameters?.mode||'osu');return json(result.statusCode,result.body,result.statusCode===200?{'Cache-Control':'public, max-age=300','Netlify-CDN-Cache-Control':'public, max-age=900'}:{});}
 if(path==='/api/replay'||path==='/api/global-replay'){
  const session=unseal(jar.ow_session||'');if(!sessionValid(session))return json(401,{error:'Sign in again to watch this replay.'});
  const id=event.queryStringParameters?.id;if(!/^[1-9]\d{0,15}$/.test(id||'') || !Number.isSafeInteger(Number(id)))return json(400,{error:'Invalid score ID'});
  let score;
  if(path==='/api/global-replay'){
   const listing=await globalStats(event.queryStringParameters?.mode||'osu');
   if(!listing.body.top?.some(row=>row.scoreId===Number(id)))return json(403,{error:'This score is not in the current global top 25 for this mode.'});
   score=await osu('/scores/'+id,session.token);
  }else{
   const [user,ownScore]=await Promise.all([osu('/me',session.token),osu('/scores/'+id,session.token)]);score=ownScore;
   if(score.user_id!==user.id)return json(403,{error:'Only your own replays can be loaded here.'});
  }
  if(score.has_replay===false)return json(404,{error:'osu! has no replay available for this score.'});
  const response=await osuFetch('https://osu.ppy.sh/api/v2/scores/'+id+'/download',{headers:{Authorization:'Bearer '+session.token},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok)return json(response.status===429?429:404,{error:response.status===429?'osu! replay downloads are rate limited. Please try later.':'This replay cannot be downloaded from osu!.'});
  const type=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(!['application/octet-stream','application/x-osu-replay'].includes(type))return json(502,{error:'osu! returned an unexpected replay format.'});
  const bytes=await imageBytes(response,4*1024*1024);
  return {statusCode:200,headers:{'Content-Type':'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'},body:bytes.toString('base64'),isBase64Encoded:true};
 }
 if(path==='/api/medal-image'){
  const file=event.queryStringParameters?.file;if(!/^[a-zA-Z0-9_-]+(?:@2x)?\.png$/.test(file||'')||file.length>150)return json(400,{error:'Invalid medal image'});
  const response=await fetch('https://assets.ppy.sh/medals/web/'+file,{redirect:'error',signal:AbortSignal.timeout(5000)});if(!response.ok)return json(404,{error:'Medal image unavailable'});
  if((response.headers.get('content-type')||'').split(';')[0]!=='image/png')return json(502,{error:'Unexpected medal image'});
  const bytes=await imageBytes(response,512*1024);return {statusCode:200,headers:{'Content-Type':'image/png','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'},body:bytes.toString('base64'),isBase64Encoded:true};
 }
 if(path==='/api/artist-image')return artistImage(event.queryStringParameters?.name);
 if(path==='/api/cover'){
  if(event.httpMethod!=='GET')return json(405,{error:'Method not allowed'});
  let url;try{url=new URL(event.queryStringParameters?.url);}catch{return json(400,{error:'Invalid cover URL'});}
  if(url.origin!=='https://assets.ppy.sh' || url.username || url.password || !/^\/beatmaps\/\d+\/covers\/cover(?:@2x)?\.(?:jpg|jpeg|png)$/.test(url.pathname))return json(400,{error:'Invalid cover URL'});
  // Profile cover URLs can include cache-version query parameters. Fetch only the validated image path.
  url.search='';url.hash='';
  const response=await fetch(url.href,{redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok)return json(502,{error:'Cover unavailable'});
  const type=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(!['image/jpeg','image/png','image/webp'].includes(type))return json(502,{error:'Unsupported cover image'});
  const bytes=await imageBytes(response);
  if(bytes.length>2*1024*1024)return json(502,{error:'Cover too large'});
  return {statusCode:200,headers:{'Content-Type':type,'Cache-Control':'public, max-age=86400','Netlify-CDN-Cache-Control':'public, durable, max-age=86400','X-Content-Type-Options':'nosniff'},body:bytes.toString('base64'),isBase64Encoded:true};
 }
 if(path==='/api/avatar'){
  if(event.httpMethod!=='GET')return json(405,{error:'Method not allowed'});
  const id=event.queryStringParameters?.id;
  if(!/^[1-9]\d{0,14}$/.test(id||'') || !Number.isSafeInteger(Number(id)))return json(400,{error:'Invalid user ID'});
  const response=await fetch('https://a.ppy.sh/'+id,{redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok)return json(502,{error:'Avatar unavailable'});
  const type=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(!['image/png','image/jpeg','image/webp','image/gif','image/avif'].includes(type))return json(502,{error:'Unsupported avatar image'});
  const bytes=await imageBytes(response);
  if(bytes.length>2*1024*1024)return json(502,{error:'Avatar too large'});
  return {statusCode:200,headers:{'Content-Type':type,'Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'},body:bytes.toString('base64'),isBase64Encoded:true};
 }
 if(path==='/api/auth/login'){
  if(!process.env.OSU_CLIENT_ID||!process.env.OSU_CLIENT_SECRET||!process.env.OSU_REDIRECT_URI)return json(503,{error:'Login is not configured yet. Add the osu! OAuth environment variables in Netlify. You can explore the demo now.'});
  callbackUrl(process.env.OSU_REDIRECT_URI);
  const state=randomBytes(24).toString('hex');const url=new URL('https://osu.ppy.sh/oauth/authorize');url.search=new URLSearchParams({client_id:process.env.OSU_CLIENT_ID,redirect_uri:process.env.OSU_REDIRECT_URI,response_type:'code',scope:'identify public',state}).toString();
  return redirect(url.toString(),[cookie('ow_state',seal({kind:'oauth-state',state,exp:Date.now()+600000}),600)]);
 }
 if(path==='/api/auth/callback'){
  const q=event.queryStringParameters||{};const saved=unseal(jar.ow_state||'');
  if(!stateValid(saved,q.state)||!timingSafeEqual(Buffer.from(q.state),Buffer.from(saved.state))||typeof q.code!=='string'||q.code.length===0||q.code.length>4096)return redirect('/?error=login',[cookie('ow_state','',0)]);
  callbackUrl(process.env.OSU_REDIRECT_URI);
  const res=await osuFetch('https://osu.ppy.sh/oauth/token',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({client_id:process.env.OSU_CLIENT_ID,client_secret:process.env.OSU_CLIENT_SECRET,code:q.code,grant_type:'authorization_code',redirect_uri:process.env.OSU_REDIRECT_URI}),signin:true,operation:'sign-in token exchange'});
  if([429,503].includes(res.status))return redirect('/?error=busy',[cookie('ow_state','',0)]);
  if(!res.ok)return redirect('/?error=login',[cookie('ow_state','',0)]);
  const token=await res.json();
  if(!sessionValid({kind:'session',token:token.access_token})||!Number.isFinite(token.expires_in)||token.expires_in<=0)return redirect('/?error=login',[cookie('ow_state','',0)]);
  let adminIdentity;
  {
   adminIdentity=await osu('/me',token.access_token,false,true);
   if(!released&&!await adminAllowlist.has(adminIdentity.id,process.env.DATABASE_URL))return redirect('/?error=admin',[cookie('ow_session','',0),cookie('ow_state','',0)]);
  }
  const age=Math.min(Math.floor(token.expires_in),86400);
  return redirect('/?connected=1',[cookie('ow_session',seal({kind:'session',token:token.access_token,...(adminIdentity?{userId:adminIdentity.id,playmode:adminIdentity.playmode}:{}),exp:Date.now()+age*1000}),age),cookie('ow_state','',0)]);
 }
 if(path==='/api/auth/logout'){
  if(event.httpMethod!=='POST')return json(405,{error:'Method not allowed'});
  const expected=callbackUrl(process.env.OSU_REDIRECT_URI).origin;
  if(event.headers.origin!==expected)return json(403,{error:'Invalid origin'});
  const client=event.queryStringParameters?.client;
  if(client!==undefined&&(typeof client!=='string'||!/^[a-f0-9-]{36}$/.test(client)))return json(400,{error:'Invalid queue client'});
  if(client&&sessionValid(releaseSession)){
   const id=await identity();if(id)await reviewQueue.signOut(id,client);
  }
  return json(200,{ok:true},{'Set-Cookie':cookie('ow_session','',0)});
 }
 if(path==='/api/wrapped/refresh'){
  const session=unseal(jar.ow_session||'');if(!sessionValid(session))return json(401,{error:'Sign in with osu! to refresh your Wrapped.'});
  if(event.headers.origin!==callbackUrl(process.env.OSU_REDIRECT_URI).origin)return json(403,{error:'Invalid origin'});
  const settings=await siteSettings.status(siteUrl,{bypassCache:true});
  if(settings.seasonClosed)return closedError();
  if(settings.maintenance)return maintenanceError(settings);
  if(settings.generationPaused)return json(409,{error:pausedMessage});
  const mode=event.queryStringParameters?.mode;if(!['osu','taiko','fruits','mania'].includes(mode))return json(400,{error:'Invalid game mode'});
  const userId=await identity();if(!userId)return json(401,{error:'Sign in again to refresh your Wrapped.'});
  await reviewQueue.refresh(userId,mode,event.queryStringParameters?.upgrade==='1');
  const refreshToken=seal({kind:'review-refresh',userId,mode,nonce:randomBytes(16).toString('hex'),exp:Date.now()+86400000});
  return json(200,{refreshToken});
 }
 if(path==='/api/wrapped/depart'){
  const session=unseal(jar.ow_session||'');if(!sessionValid(session))return json(401,{error:'Sign in with osu! first.'});
  if(event.headers.origin!==callbackUrl(process.env.OSU_REDIRECT_URI).origin)return json(403,{error:'Invalid origin'});
  const client=event.queryStringParameters?.client;
  if(typeof client!=='string'||!/^[a-f0-9-]{36}$/.test(client))return json(400,{error:'Invalid queue client'});
  // Legacy sessions without a cached identity simply retain the normal timeout fallback.
  if(Number.isSafeInteger(session.userId))await reviewQueue.depart(session.userId,client);
  return json(200,{ok:true});
 }
 if(path==='/api/wrapped'){
  const session=unseal(jar.ow_session||'');if(!sessionValid(session))return json(401,{error:'Sign in with osu! to generate your Wrapped.'});
  const player=event.queryStringParameters?.player;
  if(player!==undefined){
   if(process.env.WRAPPED_LOCAL_PLAYER_LOOKUP!=='1')return json(403,{error:'Player lookup is only available on the local server.'});
   if(typeof player!=='string'||!player.trim()||!/^[a-zA-Z0-9_ \[\]-]{1,32}$/.test(player))return json(400,{error:'Enter a valid osu! username or numeric user ID.'});
   if(event.queryStringParameters?.refreshToken)return json(400,{error:'Start a new player lookup to regenerate this preview.'});
  }
  const requestedMode=event.queryStringParameters?.mode;const validModes=['osu','taiko','fruits','mania'];if(requestedMode!==undefined&&!validModes.includes(requestedMode))return json(400,{error:'Invalid game mode'});
  const stage=event.queryStringParameters?.stage;if(stage!==undefined&&!['core','tags','full'].includes(stage))return json(400,{error:'Invalid loading stage'});
  const essentials=event.queryStringParameters?.detail==='essential';
  const queueClient=event.queryStringParameters?.client;
  if(queueClient!==undefined&&!/^[a-f0-9-]{36}$/.test(queueClient))return json(400,{error:'Invalid queue client'});
  let freshKey='';
  if(event.queryStringParameters?.refreshToken){
   const refresh=unseal(event.queryStringParameters.refreshToken);
   if(refresh?.kind!=='review-refresh'||refresh.userId!==await identity()||refresh.mode!==requestedMode||typeof refresh.nonce!=='string')return json(403,{error:'Invalid refresh request.'});
   freshKey=refresh.nonce;
  }
  const settings=await site();
  if(settings.seasonClosed)return closedError();
  if(settings.maintenance)return maintenanceError(settings);
  let ticket={status:'disabled'};
  if(!player&&process.env.DATABASE_URL){
   const identity=Number.isSafeInteger(session.userId)&&(requestedMode||session.playmode)?{id:session.userId,playmode:session.playmode}:await osu('/me',session.token);
   ticket=await reviewQueue.claim(identity.id,requestedMode||identity.playmode||'osu',queueClient||null,{generationPaused:settings.generationPaused});
   if(ticket.status==='closed')return closedError();
   if(ticket.status==='maintenance')return maintenanceError(await site());
   if(ticket.status==='paused')return json(409,{error:pausedMessage});
   // An unavailable queue falls back to the existing paced, staged loader.
   if(ticket.status==='queued'||ticket.status==='processing')return json(202,{queue:{status:ticket.status,position:ticket.position,total:ticket.total,retryAfter:ticket.retryAfter}},{'Retry-After':String(ticket.retryAfter)});
   if(ticket.status==='complete'){
    const review=ticket.data;
    await updateCompletedCommunities(review);
    return json(200,review);
   }
  }
  if(settings.generationPaused&&ticket.status!=='active')return json(409,{error:pausedMessage});
  let upgradeScores;
  const generate=async({checkedTags,checkedAttributes,dates,tagFailures,attributeFailures,upgrade})=>{
  if(upgrade){
   const {upgradeScores:scores,...review}=upgrade;
   const mode=review.mode;
   const tagged=stage==='tags'?await enrichSkillsetTags(scores,mode,session.token,checkedTags,tagFailures):restoreSkillsets(scores,mode,checkedTags);
   const skillsets=skillsetSummary(tagged,mode);
   const result={...review,essentialsOnly:false,skillsets};
   delete result.loadingStatus;
   if(stage==='core'||stage==='tags')return json(200,{...result,loadStage:stage});
   const adjusted=await enrichBeatmapAttributes(scores,mode,session.token,checkedAttributes,ticket.status==='active'?attributeFailures:undefined);
   const checks=[{name:'Community user tags',complete:skillsets.checked+(skillsets.unavailable||0)===review.sampleCount,checked:skillsets.checked,total:review.sampleCount},
    {name:'Mod-adjusted attributes',complete:adjusted.complete,...adjusted.progress}];
   return json(200,{...result,beatmapAverages:beatmapAverages(adjusted,mode),loadingStatus:{complete:checks.every(check=>check.complete),checks,retryAfterMs:adjusted.progress.retryAfterMs||1100}});
  }
  const {user,mode,best}=await reviewCore(session.token,requestedMode,(path,token)=>osu(path,token,Boolean(freshKey)),freshKey,player);
  if(stage==='core'||stage==='tags'){
   const selected=!essentials&&stage==='tags'?await enrichSkillsetTags(best,mode,session.token,checkedTags,tagFailures):restoreSkillsets(best,mode,checkedTags);
   const summary=summarize(user,selected,mode);
   const mapping=summary.sampleCount===0?await mappingStats(user.id,session.token):{status:'pending'};
   return json(200,{...summary,essentialsOnly:essentials,mapping,loadStage:stage});
  }
  const [enriched,popularBeatmapsets,taggedScores,creditedScores]=await Promise.all([enrichMapDates(best,session.token,dates),globalStats.popularBeatmapsets(mode),essentials?best:enrichSkillsetTags(best,mode,session.token,checkedTags,tagFailures),enrichMapperCredits(best,session.token)]);
  const credited=enriched.map((score,index)=>({...score,beatmap:{...score.beatmap,...(Array.isArray(creditedScores[index]?.beatmap?.owners)?{owners:creditedScores[index].beatmap.owners}:{})},wrappedSkillsets:taggedScores[index]?.wrappedSkillsets}));
  const withAttributes=essentials?credited:await enrichBeatmapAttributes(credited,mode,session.token,checkedAttributes,ticket.status==='active'?attributeFailures:undefined);
  const summary=summarize(user,withAttributes,mode,{popularBeatmapsets});
  const [mapping,medal]=await Promise.all([mappingStats(user.id,session.token),rarestMedal(user.user_achievements)]);
  const medalComplete=!Array.isArray(user.user_achievements)||!user.user_achievements.some(row=>new Date(row.achieved_at).getUTCFullYear()===2026)||Boolean(medal.medalRarityUpdatedAt);
  const checks=[
   {name:'Difficulty mapper credits',complete:creditedScores.complete!==false,...creditedScores.progress},
   {name:'Ranked dates',complete:enriched.complete!==false,...enriched.progress},
   {name:'Mod-adjusted attributes',complete:withAttributes.complete!==false,...withAttributes.progress},
   {name:'Mapping catalogue',complete:mapping.status==='ready',checked:mapping.checkedPages,unit:'pages',retryAfterMs:1100},
   {name:'Medal rarity',complete:medalComplete,retryAfterMs:60000},
   {name:'Community user tags',complete:summary.skillsets.checked+(summary.skillsets.unavailable||0)===summary.sampleCount,checked:summary.skillsets.checked,total:summary.sampleCount,retryAfterMs:1100}
  ];
  if(essentials){
   for(const field of Object.values(summary.beatmapAverages.metrics))delete field.adjusted;
   summary.skillsets={status:'skipped',total:summary.sampleCount,checked:0,tagged:0,rows:[]};
  }
  const required=essentials?checks.filter(check=>!['Mod-adjusted attributes','Community user tags'].includes(check.name)):checks;
  const unfinished=required.filter(check=>!check.complete);
  const loadingStatus={complete:!unfinished.length,checks:required,retryAfterMs:unfinished.length?Math.min(...unfinished.map(check=>check.retryAfterMs||1100)):0};
  if(essentials&&loadingStatus.complete){
   // Keep the original selection for a later upgrade in the encrypted server result only.
   const selected=new Map();
   for(const score of credited)if(new Date(score.ended_at||score.created_at).getUTCFullYear()===2026)selected.set(String(score.id),score);
   upgradeScores=[...selected.values()]
    .map(({id,ended_at,created_at,mods,beatmap,beatmap_id,beatmapset})=>({id,ended_at,created_at,mods,beatmap,beatmap_id,
     beatmapset:beatmapset&&{id:beatmapset.id,title:beatmapset.title,artist:beatmapset.artist,creator:beatmapset.creator,covers:beatmapset.covers}}));
  }
  return json(200,{...summary,essentialsOnly:essentials,loadingStatus,mapping,...medal});
  };
  return await timeBatch({client:queueClient||ticket.job||session.token,stage:stage||'full'},async()=>{
   let response,data=null,progress,previousSize,previousDates,previousFailures,previousAttributeFailures,longRetry=false;
   try{
    progress=await reviewQueue.readCheckpoint(ticket);
    previousDates=new Map(progress.dates);
    previousFailures=new Map(progress.tagFailures);
    previousAttributeFailures=new Map(progress.attributeFailures);
    previousSize=progress.checkedTags.size+progress.checkedAttributes.size;
    response=await generate(progress);
    if(response.statusCode===200)data=JSON.parse(response.body);
   }catch(error){
    longRetry=error.name!=='TimeoutError'&&[429,503].includes(error.status);
    throw error;
   }finally{
    const datesChanged=previousDates&&Array.from(progress.dates).some(([id,entry])=>previousDates.get(id)!==entry);
    const failuresChanged=previousFailures&&Array.from(progress.tagFailures).some(([id,count])=>previousFailures.get(id)!==count);
    const attributeFailuresChanged=previousAttributeFailures&&Array.from(progress.attributeFailures).some(([key,count])=>previousAttributeFailures.get(key)!==count);
    const checkpoint=progress&&(attributeFailuresChanged||failuresChanged||datesChanged||progress.checkedTags.size+progress.checkedAttributes.size>previousSize)?progress:null;
    const saved=await reviewQueue.release(ticket,upgradeScores?{...data,upgradeScores}:data,checkpoint,longRetry);
    if(data?.loadingStatus?.complete&&(player||(ticket.status==='active'&&saved?.status!=='unavailable'))){
     await updateCompletedCommunities(data,Boolean(player));
     response.body=JSON.stringify(data);
    }
    if(checkpoint&&saved?.status==='unavailable'&&!data?.loadingStatus?.complete)
     throw Object.assign(Error('Unable to save generation progress yet. Please wait.'),{status:503});
    if(response&&(ticket.status==='unavailable'||saved?.status==='unavailable'))
     response.headers={...response.headers,'X-Wrapped-Database-Status':'unavailable'};
   }
   return {response,data};
  });

 }
 return json(404,{error:'Not found'});
 }catch(error){const retryable=error.name==='TimeoutError'||[429,503].includes(error.status);
  console.error('Wrapped request failed:',error.name,{route:path.split('?')[0],operation:error.operation,phase:error.phase,waitMs:error.waitMs,requestMs:error.requestMs});
  if(path==='/api/auth/callback'&&retryable)return redirect('/?error=busy',[cookie('ow_state','',0)]);
  if(error.name==='TimeoutError')return json(503,{error:'Timed out waiting for osu! data. Please try again shortly.'},{'Retry-After':'10'});
  return json(error.status||500,{error:error.status?error.message:'Could not generate your Wrapped. Check deployment configuration or try again shortly.'},[429,503].includes(error.status)?{'Retry-After':'60'}:{});}
}


