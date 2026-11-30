import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
export const reviewStorage={async query(url,text,params){const {neon}=await import('@neondatabase/serverless');return neon(url).query(text,params,{fetchOptions:{signal:AbortSignal.timeout(2500)}});}};
function key(secret){if(typeof secret!=='string'||secret.length<32)throw Error('Review storage requires a session secret.');return createHash('sha256').update('wrapped-review-storage:'+secret).digest();}
const maxCompressedInput=16*1024*1024;
export function encryptReview(value,secret){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(secret),iv);
 let payload=Buffer.from(JSON.stringify(value));
 if(payload.length>=4096&&payload.length<=maxCompressedInput){
  const compressed=gzipSync(payload,{level:1});
  if(compressed.length<payload.length)payload=compressed;
 }
 const encrypted=Buffer.concat([cipher.update(payload),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64');
}
export function decryptReview(value,secret){
 try{
  const bytes=Buffer.from(value,'base64'),cipher=createDecipheriv('aes-256-gcm',key(secret),bytes.subarray(0,12));
  cipher.setAuthTag(bytes.subarray(12,28));
  let payload=Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]);
  // Older entries contain plain JSON. Only authenticated gzip payloads use inflation.
  if(payload[0]===0x1f&&payload[1]===0x8b)payload=gunzipSync(payload,{maxOutputLength:maxCompressedInput});
  return JSON.parse(payload.toString());
 }catch{return null;}
}
