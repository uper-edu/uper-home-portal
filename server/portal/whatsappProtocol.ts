import {createHmac,timingSafeEqual} from 'node:crypto';
export function validWhatsAppSignature(raw:Buffer,signature:unknown,secret:string){
  if(typeof signature!=='string'||!/^sha256=[a-f0-9]{64}$/.test(signature)||!secret)return false;
  const a=Buffer.from(signature.slice(7),'hex'),b=createHmac('sha256',secret).update(raw).digest();
  return a.length===b.length&&timingSafeEqual(a,b);
}
export function waMessageIdentity(message:any,contact:any={}){
  const bsuid=message.from_user_id||contact.user_id;
  const waId=message.from||contact.wa_id;
  const key=bsuid||waId;
  if(typeof key!=='string'||key.length>191||!/^[A-Za-z0-9._:-]+$/.test(key))throw Error('whatsapp_identity_invalid');
  return {key,bsuid:typeof bsuid==='string'?bsuid:undefined,waId:typeof waId==='string'?waId:undefined};
}
