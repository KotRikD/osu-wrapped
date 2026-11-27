import {databaseWarning} from './database-diagnostics.mjs';
import {createHmac} from 'node:crypto';
import {MAPPING_CLUBS,assignMappingClub} from '../../../src/mapping-clubs.js';
const CLUBS=Object.fromEntries(MAPPING_CLUBS.map(club=>[club.id,club]));
export const CLUB_RULES_VERSION='mapping-2026-v1';
export const COMMUNITY_MINIMUM=1;
const modes=['all'];
const upsert=`INSERT INTO wrapped_mapping_club_assignments (participant_key, year, mode, club_id, rules_version)
 VALUES ($1, $2, $3, $4, $5)
 ON CONFLICT (participant_key, year, mode) DO UPDATE SET club_id=EXCLUDED.club_id, rules_version=EXCLUDED.rules_version, updated_at=now()
 WHERE wrapped_mapping_club_assignments.club_id IS DISTINCT FROM EXCLUDED.club_id
 OR wrapped_mapping_club_assignments.rules_version IS DISTINCT FROM EXCLUDED.rules_version
 OR wrapped_mapping_club_assignments.updated_at < now() - interval '1 day'`;
const counts=`SELECT club_id, count(*)::int AS count FROM wrapped_mapping_club_assignments
 WHERE year=$1 AND mode=$2 AND rules_version=$3 GROUP BY club_id`;
async function neonQuery(url,text,params){
 const {neon}=await import('@neondatabase/serverless');
 return neon(url).query(text,params,{fetchOptions:{signal:AbortSignal.timeout(2500)}});
}
export function createMappingClubCommunity({query=neonQuery,now=()=>Date.now()}={}){
 const cache=new Map();let retryAfter=0;
 async function readCounts(databaseUrl,year,mode){
  if(!databaseUrl||now()<retryAfter)return {status:'unavailable'};
  try{
   const key=year+':'+mode+':'+CLUB_RULES_VERSION,stored=cache.get(key);
   if(stored&&stored.expires>now())return stored.data;
   const rows=await query(databaseUrl,counts,[year,mode,CLUB_RULES_VERSION]);
   const valid=rows.filter(row=>Object.hasOwn(CLUBS,row.club_id)&&Number.isSafeInteger(Number(row.count))&&Number(row.count)>=0);
   const total=valid.reduce((sum,row)=>sum+Number(row.count),0);
   const data=total<COMMUNITY_MINIMUM?{status:'collecting',minimum:COMMUNITY_MINIMUM}:{status:'ready',total,year:year,mode:mode,rulesVersion:CLUB_RULES_VERSION,updatedAt:new Date(now()).toISOString(),clubs:Object.keys(CLUBS).map(id=>{const count=Number(valid.find(row=>row.club_id===id)?.count||0);return {id,count,percentage:count/total*100};})};
   cache.set(key,{expires:now()+60000,data});return data;
  }catch(error){databaseWarning('mapping club community',error);retryAfter=now()+60000;return {status:'unavailable'};}
 }
 async function recordClub(summary,{databaseUrl,trackingSecret}={}){
  if(!databaseUrl||typeof trackingSecret!=='string'||trackingSecret.length<32)return null;
  if(!Number.isSafeInteger(summary?.user?.id)||summary.user.id<=0||summary.demo||!modes.includes(summary.mode)||summary.year!==2026||!Object.hasOwn(CLUBS,summary.club?.id||''))return null;
  if(now()<retryAfter)return {status:'unavailable'};
  try{
   const participantKey=createHmac('sha256',trackingSecret).update('osu-wrapped-mapping:'+summary.user.id).digest('hex');
   await query(databaseUrl,upsert,[participantKey,summary.year,summary.mode,summary.club.id,CLUB_RULES_VERSION]);
   return await readCounts(databaseUrl,summary.year,summary.mode);
  }catch(error){databaseWarning('mapping club community',error);retryAfter=now()+60000;return {status:'unavailable'};}
 }
 return Object.assign(recordClub,{readCounts});
}
const recordMapping=createMappingClubCommunity();
export function recordMappingClubCommunity(summary,mapping,config){
 const club=assignMappingClub(mapping);
 if(!club)return Promise.resolve(null);
 return recordMapping({...summary,mode:'all',club:{id:club.id}},config);
}

export const readMappingCounts=recordMapping.readCounts;
