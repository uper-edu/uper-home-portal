export type WhatsAppContactPrefill={email?:string;phone?:string;contactName?:string};
const confirmations={zh:'UPER 确认报名联系人资料',en:'UPER confirm enrollment contact',id:'UPER konfirmasi kontak pendaftaran'};
export const whatsAppPrefillText=(nonce:string,language:'zh'|'en'|'id'='en')=>confirmations[language]+'\n[UPER-PREFILL:'+nonce+']';
/** Exact product-generated control envelope, not a classifier of user language. */
export function parseWhatsAppPrefillText(text:unknown){
  if(typeof text!=='string')return;
  const line=text.split('\n');if(line.length!==2||!Object.values(confirmations).includes(line[0]))return;
  return /^\[UPER-PREFILL:([A-Za-z0-9_-]{32})\]$/.exec(line[1])?.[1];
}
export function statedWhatsAppContact(contact:any,evidenceIds:string[],messages:{id:string;body:string;direction:string}[]){
  const evidence=messages.filter(m=>m.direction==='in'&&evidenceIds.includes(m.id));
  const email=typeof contact?.email==='string'?contact.email.trim().toLowerCase():'';
  const name=typeof contact?.name==='string'?contact.name.trim():'';
  const ownEmail=email&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&email.length<=191&&evidence.some(m=>m.body.toLowerCase().includes(email));
  const ownName=name&&name.length<=120&&evidence.some(m=>m.body.includes(name));
  if(!ownEmail&&!ownName)return;
  return {subject:'contact',...(ownEmail?{email}:{}),...(ownName?{name}:{}),evidenceMessageIds:evidence.map(m=>m.id)};
}
/** Prefill cannot silently combine two different contacts or overwrite an existing draft. */
export function mergeWhatsAppContactPrefill(current:WhatsAppContactPrefill,incoming:WhatsAppContactPrefill,touched:Partial<Record<keyof WhatsAppContactPrefill,boolean>>={}){
  const email=(s:string|undefined)=>(s??'').trim().toLowerCase(),phone=(s:string|undefined)=>(s??'').replace(/\D/g,'');
  const keys=['email','phone'] as const;let matched=false,existing=false;
  for(const key of keys){const a=key==='email'?email(current[key]):phone(current[key]),b=key==='email'?email(incoming[key]):phone(incoming[key]);
    if(a){existing=true;if(b&&a!==b)return {state:'conflict' as const,patch:{}};if(b&&a===b)matched=true;}
  }
  if(existing&&!matched)return {state:'conflict' as const,patch:{}};
  const patch:WhatsAppContactPrefill={};for(const key of ['email','phone','contactName'] as const)if(!current[key]?.trim()&&!touched[key]&&incoming[key])patch[key]=incoming[key];
  return {state:Object.keys(patch).length?'applied' as const:'unchanged' as const,patch};
}
