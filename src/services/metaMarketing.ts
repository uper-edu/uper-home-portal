import {hasMetaSource,metaSource,metaSourceHeader,type MetaSource} from '../utils/metaConversions';

const localChoice='uper_meta_choice_state';
let first:MetaSource|undefined,last:MetaSource|undefined;
let click:{value:string;at:number}|undefined;
let blockedInMemory=false;
let viewedClass:string|undefined;
export function announceMetaClassView(id:string|undefined){viewedClass=id;window.dispatchEvent(new Event('uper-meta-class-view'));}
export function currentMetaClassView(){return viewedClass;}
/** Without opt-in, source evidence stays in this page journey/URL until a business submission. */
export function observeMarketingSource(path=location.pathname||'/',search=location.search||''){
  const rawClick=new URLSearchParams(search).get('fbclid');
  if(rawClick&&/^[A-Za-z0-9_-]{1,500}$/.test(rawClick)&&click?.value!==rawClick)click={value:rawClick,at:Date.now()};
  const source=metaSource(search,path);
  if(hasMetaSource(source)){first??=source;last=source;}
  return {first,last};
}
export function marketingHeaders():Record<string,string>{
  if(typeof location==='undefined')return {};
  observeMarketingSource();
  const blocked=metaLocallyBlocked();
  return {...(last?{'X-Marketing-Source':metaSourceHeader(last)}:{}),...(first?{'X-Marketing-First-Source':metaSourceHeader(first)}:{}),...(blocked?{'X-Marketing-Blocked':'1'}:{})};
}
export function locallyBlockMeta(){
  blockedInMemory=true;
  try{localStorage.setItem(localChoice,'blocked');}catch{/* browser block still applies to this tab */}
  window.dispatchEvent(new Event('uper-meta-choice'));
}
export function metaChoiceSaved(choice:string){
  blockedInMemory=choice!=='accepted';
  try{localStorage.setItem(localChoice,choice==='accepted'?'accepted':'blocked');}catch{/* storage is optional */}
  window.dispatchEvent(new Event('uper-meta-choice'));
}
export function metaLocallyBlocked(){try{return blockedInMemory||localStorage.getItem(localChoice)==='blocked';}catch{return blockedInMemory;}}
export function reconcileMetaChoice(choice:string){
  // Another tab may have explicitly opted in after a withdrawal. Both the server and the saved
  // browser choice must agree; a stale response cannot undo a local rejection awaiting persistence.
  try{if(choice==='accepted'&&localStorage.getItem(localChoice)==='accepted')blockedInMemory=false;}catch{/* retain the current tab's decision */}
}
export function marketingSourceSnapshot(){observeMarketingSource();return {first,last};}

export function currentMetaClick(){return click;}

export function clearMetaBrowserIdentifiers(){
  click=undefined;
  if(typeof document==='undefined')return;
  const parts=location.hostname.split('.');
  for(const name of ['_fbp','_fbc']){
    document.cookie=name+'=; Max-Age=0; Path=/';
    for(let i=0;i<parts.length-1;i++)document.cookie=name+'=; Max-Age=0; Path=/; Domain=.'+parts.slice(i).join('.');
  }
  const url=new URL(location.href);
  if(url.searchParams.has('fbclid')){url.searchParams.delete('fbclid');history.replaceState(history.state,'',url);}
}
