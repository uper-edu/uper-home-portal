import {readCredentialKeyring,sealCredential,openCredential} from './integrationCredentialCrypto.ts';
import {publicWaAttachment} from '../../src/utils/whatsapp.ts';
import {waEnvironment,readWhatsAppSettings,whatsAppCredential} from './whatsappSettings.ts';
import {invalid} from './trustWorkflow.ts';
const scope=()=>({environment:waEnvironment(),type:'whatsapp-media',resource:'default'});
/** Encrypted private archive; never reuse the public CMS media bucket or public URLs. */
export async function readWhatsAppMedia(db:any,messageId:string,request:typeof fetch=fetch){
  const env=waEnvironment();
  const cached=(await db.query('SELECT content FROM whatsapp_media WHERE environment=:p1 AND message_id=:p2',[env,messageId])).rows[0];
  if(cached){
    const data=openCredential(readCredentialKeyring(),scope(),messageId,'v1',cached.content);
    const bytes=Buffer.from(data.content,'base64');
    if(!publicWaAttachment({mime:data.mime,size:bytes.length}))invalid('whatsapp_media_type_rejected',415);
    return {bytes,mime:data.mime};
  }
  const message=(await db.query('SELECT data FROM whatsapp_messages WHERE environment=:p1 AND id=:p2',[env,messageId])).rows[0];
  const media=message?.data?.media;
  if(!media?.id||!/^\d{1,32}$/.test(media.id))invalid('whatsapp_media_unavailable',404);
  const settings=await readWhatsAppSettings(db),key=await whatsAppCredential(db,settings);
  if(!key?.accessToken)invalid('whatsapp_credential_required',409);
  const metadata=await request('https://graph.facebook.com/'+settings.apiVersion+'/'+media.id,{headers:{Authorization:'Bearer '+key.accessToken},signal:AbortSignal.timeout(15000)});
  if(!metadata.ok)invalid('whatsapp_media_expired',410);
  const file=await metadata.json() as any;
  if(!publicWaAttachment({mime:file.mime_type,size:file.file_size}))invalid('whatsapp_media_type_rejected',415);
  const url=new URL(file.url);
  if(url.protocol!=='https:'||!['lookaside.fbsbx.com','lookaside.facebook.com'].includes(url.hostname))invalid('whatsapp_media_origin_rejected',415);
  const response=await request(url,{headers:{Authorization:'Bearer '+key.accessToken},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok||!response.body)invalid('whatsapp_media_unavailable',404);
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>10*1024*1024)invalid('whatsapp_media_too_large',413);chunks.push(part.value);}}finally{await reader.cancel();}
  if(!size)invalid('whatsapp_media_unavailable',404);
  const bytes=Buffer.concat(chunks);
  const content=sealCredential(readCredentialKeyring(),scope(),messageId,'v1',{content:bytes.toString('base64'),mime:file.mime_type});
  await db.query('INSERT INTO whatsapp_media(environment,message_id,content,created_at) VALUES(:p1,:p2,:p3,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE message_id=message_id',[env,messageId,content]);
  return {bytes,mime:String(file.mime_type)};
}
