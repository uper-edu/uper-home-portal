import {hasMetaSource,metaSource,metaSourceHeader,type MetaSource} from '../utils/metaConversions';


let first:MetaSource|undefined,last:MetaSource|undefined;
let click:{value:string;at:number}|undefined;

let viewedClass:string|undefined;
export function announceMetaClassView(id:string|undefined){viewedClass=id;window.dispatchEvent(new Event('uper-meta-class-view'));}
export function currentMetaClassView(){return viewedClass;}
/** Source evidence is attached only to business submissions. */
export function observeMarketingSource(path=location.pathname||'/',search=location.search||''){
  const rawClick=new URLSearchParams(search).get('fbclid');
  if(rawClick&&/^[A-Za-z0-9_-]{1,500}$/.test(rawClick)&&click?.value!==rawClick)click={value:rawClick,at:Date.now()};
  if(click&&typeof document!=='undefined')document.cookie='_fbc=fb.1.'+click.at+'.'+click.value+'; Path=/; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');
  const source=metaSource(search,path);
  if(hasMetaSource(source)){first??=source;last=source;}
  return {first,last};
}
export function marketingHeaders():Record<string,string>{
  if(typeof location==='undefined')return {};
  observeMarketingSource();
  return {...(last?{'X-Marketing-Source':metaSourceHeader(last)}:{}),...(first?{'X-Marketing-First-Source':metaSourceHeader(first)}:{})};
}
export function marketingSourceSnapshot(){observeMarketingSource();return {first,last};}

export function currentMetaClick(){return click;}
