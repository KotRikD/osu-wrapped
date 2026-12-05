import {reviewStorage} from './review-storage.mjs';

export const defaultSiteSettings={
 generationPaused:false,maintenance:false,seasonClosed:false,noticeEnabled:false,siteSettingsAt:0,
 message:'osu! Wrapped will be briefly unavailable for scheduled maintenance. Please check back soon.'
};
export const closedMessage='osu! Wrapped 2026 has concluded. Thank you for playing!';
export const pausedMessage='New Wraps are temporarily paused. Existing jobs can finish. Please try again later.';

export function createSiteSettings({query=(...args)=>reviewStorage.query(...args),now=Date.now}={}){
 let cache=null,pending=null;
 function settings(row,siteSettingsAt){
  return {generationPaused:row.generation_paused===true,maintenance:row.maintenance===true,seasonClosed:row.season_closed===true,
   noticeEnabled:row.notice_enabled===true,message:row.message||defaultSiteSettings.message,siteSettingsAt};
 }
 function remember(url,value){cache={url,value,until:now()+15000};return value;}
 async function read(url){
  const checkedAt=now();
  const [row]=await query(url,"SELECT generation_paused, maintenance, notice_enabled, message, to_jsonb(settings)->'season_closed' AS season_closed FROM wrapped_site_settings settings WHERE id=1",[]);
  if(!row)throw Error('Missing site settings row');
  return settings(row,checkedAt);
 }
 return {
  async status(url,{fresh=false,bypassCache=false}={}){
   if(!url)return defaultSiteSettings;
   if(fresh)return read(url);
   if(!bypassCache&&cache?.url===url&&cache.until>now())return cache.value;
   if(pending?.url===url)return pending.request;
   const previous=cache?.url===url?cache.value:defaultSiteSettings;
   const before=cache;
   const request=read(url).catch(()=>previous).then(value=>cache===before?remember(url,value):cache?.url===url?cache.value:value);
   pending={url,request};
   try{return await request;}finally{if(pending?.request===request)pending=null;}
  },
  async save(url,value){
   const message=typeof value?.message==='string'?value.message.trim():'';
   if(typeof value?.generationPaused!=='boolean'||typeof value.maintenance!=='boolean'||typeof value.noticeEnabled!=='boolean'||(value.seasonClosed!==undefined&&typeof value.seasonClosed!=='boolean')||!message||[...message].length>500){
    throw Object.assign(Error('Enter a notice between 1 and 500 characters and valid site settings.'),{status:400});
   }
   const [row]=await query(url,'UPDATE wrapped_site_settings SET generation_paused=$1, maintenance=$2, notice_enabled=$3, message=$4, season_closed=COALESCE($5,season_closed) WHERE id=1 RETURNING generation_paused, maintenance, notice_enabled, message, season_closed',[value.generationPaused,value.maintenance,value.noticeEnabled,message,value.seasonClosed??null]);
   if(!row)throw Error('Missing site settings row');
   return remember(url,settings(row,now()));
  }
 };
}

export const siteSettings=createSiteSettings();
export const publicSiteSettings=settings=>({
 maintenance:settings.maintenance,
 seasonClosed:settings.seasonClosed,
 generationPaused:settings.generationPaused,
 siteSettingsAt:settings.siteSettingsAt,
 notice:settings.noticeEnabled?settings.message:''
});
