import {hasMetaSource,metaSource,metaSourceHeader,type MetaSource} from '../utils/metaConversions';
import type {MetaCourseContext} from '../utils/metaCourseContext';


let first:MetaSource|undefined,last:MetaSource|undefined;
let click:{value:string;at:number}|undefined;

let viewedClass:MetaCourseContext|undefined;
export function announceMetaClassView(value:MetaCourseContext|undefined){viewedClass=value;window.dispatchEvent(new Event('uper-meta-class-view'));}
export function currentMetaClassView(){return viewedClass;}
/** Source evidence is attached only to business submissions. */
export function observeMarketingSource(path=location.pathname||'/',search=location.search||''){
  const rawClick=new URLSearchParams(search).get('fbclid');
  const stored=typeof document==='undefined'||typeof document.cookie!=='string'?undefined:document.cookie.split(';').map(s=>s.trim()).find(s=>s.startsWith('_fbc='))?.slice(5);
  if(rawClick&&/^[A-Za-z0-9_-]{1,500}$/.test(rawClick)&&click?.value!==rawClick){
    const parts=stored?.match(/^fb\.\d\.(\d{13})\.([A-Za-z0-9_-]{1,500})$/),at=Number(parts?.[1]),now=Date.now();
    click={value:rawClick,at:parts?.[2]===rawClick&&at<=now&&now-at<90*86400000?at:now};
  }
  if(click&&typeof document!=='undefined'){
    const value='fb.1.'+click.at+'.'+click.value,remaining=Math.floor((click.at+90*86400000-Date.now())/1000);
    if(value!==stored&&remaining>0)document.cookie='_fbc='+value+'; Path=/; Max-Age='+remaining+'; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');
  }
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
