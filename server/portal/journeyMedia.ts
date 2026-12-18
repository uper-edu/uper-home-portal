import {journeySource,type JourneySource} from '../../src/utils/customerJourney.ts';

type Asset='image'|'thumbnail'|'video';
/** Never use client-provided URLs. Only allow the CDN media field from a verified inbound webhook. */
export function referralAsset(raw:any,asset:Asset){
  if(raw?.source_type!=='ad'||!['image','thumbnail','video'].includes(asset)
    ||raw.media_type!==(asset==='image'?'image':'video'))return;
  const value=raw[asset+'_url'];
  if(typeof value!=='string'||value.length>8192)return;
  try{
    const url=new URL(value);
    if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
      /^(?:[a-z0-9-]+\.)+(?:fbcdn\.net|cdninstagram\.com|whatsapp\.net)$/.test(url.hostname))return url;
  }catch{/* expired or malformed evidence */}
}
export function inboundSource(raw:any,thread:string,id:string):JourneySource{
  const source=journeySource(raw);
  const path='/api/crm/reception/whatsapp/'+encodeURIComponent(thread)+'/journey-media/'+encodeURIComponent(id)+'/';
  const image=source.media==='video'?'thumbnail':'image';
  if(referralAsset(raw,image))source.preview=path+image;
  if(referralAsset(raw,'video'))source.video=path+'video';
  return source;
}
export async function loadJourneyAsset(raw:any,asset:Asset,request:typeof fetch=fetch){
  const url=referralAsset(raw,asset);
  if(!url)return;
  const response=await request(url,{redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
  const type=response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  const limit=(asset==='video'?24:5)*1024*1024;
  if(response.status!==200||!type||!(asset==='video'?['video/mp4','video/webm']:['image/jpeg','image/png','image/webp','image/avif']).includes(type)
    ||Number(response.headers.get('content-length'))>limit){
    await response.body?.cancel();return;
  }
  const reader=response.body?.getReader();if(!reader)return;
  const chunks:Uint8Array[]=[];let bytes=0;
  for(;;){
    const part=await reader.read();if(part.done)break;
    bytes+=part.value.length;
    if(bytes>limit){await reader.cancel();return;}
    chunks.push(part.value);
  }
  return bytes?{type,body:Buffer.concat(chunks)}:undefined;
}
