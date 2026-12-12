import {whatsAppTemplateText} from './whatsapp';
export type WhatsAppTemplateInput={name:string;language:string;parameters:string[];buttonParameters?:Record<string,string>;purpose:'answer'|'schedule'|'price'|'marketing';basisId?:string};
/** Only supported approved components are offered; media/named headers remain explicit exclusions. */
export function whatsappTemplateDefinition(data:any){
 const parts=data?.components;if(!Array.isArray(parts))return null;
 const withoutButtons={...data,components:parts.filter((c:any)=>c.type!=='BUTTONS')},body=whatsAppTemplateText(withoutButtons);
 if(body===null)return null;
 const buttons=parts.find((c:any)=>c.type==='BUTTONS')?.buttons??[];
 if(!Array.isArray(buttons)||buttons.length>10)return null;
 const links:{index:string;text:string;prefix:string;dynamic:boolean}[]=[];
 for(const [index,b] of buttons.entries()){
  if(b.type==='URL'){
   if(typeof b.url!=='string'||typeof b.text!=='string')return null;
   const dynamic=b.url.includes('{{');if(dynamic&&(!b.url.endsWith('{{1}}')||b.url.slice(0,-5).includes('{{')))return null;
   const prefix=dynamic?b.url.slice(0,-5):b.url;
   let url:URL;try{url=new URL(prefix+(dynamic?'example':''));}catch{return null;}
   if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return null;
   links.push({index:String(index),text:b.text,prefix,dynamic});
  }else if(!['QUICK_REPLY','PHONE_NUMBER'].includes(b.type)||JSON.stringify(b).includes('{{'))return null;
 }
 const indexes=[...body.matchAll(/\{\{(\d+)\}\}/g)].map(m=>Number(m[1]));
 const header=parts.find((c:any)=>c.type==='HEADER')?.text,footer=parts.find((c:any)=>c.type==='FOOTER')?.text;
 return {body,count:Math.max(0,...indexes),links,withoutButtons,header:typeof header==='string'?header:undefined,footer:typeof footer==='string'?footer:undefined,buttonLabels:buttons.map((b:any)=>b.text).filter((v:any)=>typeof v==='string')};
}
export function renderWhatsAppTemplate(data:any,input:Pick<WhatsAppTemplateInput,'parameters'|'buttonParameters'>){
 const definition=whatsappTemplateDefinition(data);if(!definition)return null;
 const text=whatsAppTemplateText(definition.withoutButtons,input.parameters);if(text===null)return null;
 const supplied=input.buttonParameters??{},expected=definition.links.filter(l=>l.dynamic);
 if(Object.keys(supplied).some(key=>!expected.some(b=>b.index===key)))return null;
 const links=[];
 for(const b of definition.links){const suffix=b.dynamic?supplied[b.index]:'';if(b.dynamic&&(typeof suffix!=='string'||!suffix||suffix.length>1000||/[\x00-\x20\x7f]/.test(suffix)))return null;
  const href=b.prefix+suffix;let url:URL;try{url=new URL(href);}catch{return null;}
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.origin!==new URL(b.prefix+(b.dynamic?'example':'')).origin)return null;
  links.push({...b,href});
 }
 return {text,links,components:[...(input.parameters.length?[{type:'body',parameters:input.parameters.map(text=>({type:'text',text}))}]:[]),...expected.map(b=>({type:'button',sub_type:'url',index:b.index,parameters:[{type:'text',text:supplied[b.index]}]}))]};
}
