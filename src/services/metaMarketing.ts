import {hasMetaSource,metaPublicPath,metaSource,metaSourceHeader,type MetaSource} from '../utils/metaConversions';
import type {MetaCourseContext} from '../utils/metaCourseContext';
import {createBrowserUuid} from '../utils/browserUuid';
import {verifyVisitorSession,visitorScope} from './visitorScope';
import {createMarketingCapture} from './marketingCapture';
import {marketingJourneyKey,readMarketingJourney,appendMarketingTouch,marketingJourneyValue,mergeMarketingJourneys,type MarketingJourney} from '../utils/marketingJourney';


let first:MetaSource|undefined,last:MetaSource|undefined;
let click:{value:string;at:number}|undefined;
let journey:MarketingJourney|undefined;
let captureQueue:ReturnType<typeof createMarketingCapture>|undefined;
const captures=new Set<Promise<void>>(),failedCaptures=new Set<string>();
function rememberedJourney(){
 const current=readMarketingJourney(journey?marketingJourneyValue(journey):null);
 try{journey=mergeMarketingJourneys(current,readMarketingJourney(localStorage.getItem(marketingJourneyKey)));}catch{journey=current;}
 first=journey.touches[0];last=journey.touches.at(-1);return journey;
}
function captureObservation(source:MetaSource,search:string,browserClick:string|undefined){
 if(typeof window==='undefined')return;
 const params=new URLSearchParams(search),clicks:Record<string,string>={};
 for(const key of ['gclid','gbraid','wbraid','ttclid']){const values=params.getAll(key);if(values.length===1&&values[0]&&values[0].length<=1000&&!/[\x00-\x20\x7f]/.test(values[0]))clicks[key]=values[0];}
 if(!hasMetaSource(source)&&!Object.keys(clicks).length&&!params.has('fbclid'))return;
 captureQueue??=createMarketingCapture({storage:()=>{try{return localStorage;}catch{return undefined;}},session:verifyVisitorSession,scope:visitorScope,request:(input,init)=>fetch(input,init),uuid:createBrowserUuid,
  hash:async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),v=>v.toString(16).padStart(2,'0')).join(''),
  observed:original=>{
   journey=mergeMarketingJourneys(rememberedJourney(),{version:1,touches:[original],trimmed:false});first=journey.touches[0];last=journey.touches.at(-1);
   try{localStorage.setItem(marketingJourneyKey,marketingJourneyValue(journey));}catch{/* business flow remains usable */}
  }});
 const captureKey=JSON.stringify([source.parameters,source.conflicts,clicks,browserClick??'']);
 const work=captureQueue.capture(source,clicks,browserClick);captures.add(work);
 void work.then(()=>{failedCaptures.delete(captureKey);},()=>{failedCaptures.add(captureKey);}).finally(()=>{captures.delete(work);});
}
/** Source collection gets a short head start, never a new prerequisite for buying. */
export function settleMarketingCapture(){
 if(typeof window==='undefined'||typeof location==='undefined')return;
 observeMarketingSource();if(!captures.size)return;
 let timer:ReturnType<typeof setTimeout>|undefined;
 return Promise.race([Promise.allSettled([...captures]),new Promise<void>(resolve=>{timer=setTimeout(resolve,1000);})]).finally(()=>{if(timer)clearTimeout(timer);});
}

function fbcCookie(){
 try{return typeof document.cookie==='string'?document.cookie.split(';').map(s=>s.trim()).find(s=>s.startsWith('_fbc='))?.slice(5):undefined;}catch{return undefined;}
}

let viewedClass:MetaCourseContext|undefined;
export function announceMetaClassView(value:MetaCourseContext|undefined){viewedClass=value;window.dispatchEvent(new Event('uper-meta-class-view'));}
export function currentMetaClassView(){return viewedClass;}
/** Source observations never create customer, order or conversion facts. */
export function observeMarketingSource(path=location.pathname||'/',search=location.search||''){
  if(!metaPublicPath(path)&&!/^\/(?:about|faq|news|contact|link|csca|consultancy|tours)(?:\/|$)/.test(path))return {first,last};
  const rawClick=new URLSearchParams(search).get('fbclid');
  const stored=fbcCookie();
  if(rawClick&&/^[A-Za-z0-9_-]{1,500}$/.test(rawClick)&&click?.value!==rawClick){
    const parts=stored?.match(/^fb\.\d\.(\d{13})\.([A-Za-z0-9_-]{1,500})$/),at=Number(parts?.[1]),now=Date.now();
    click={value:rawClick,at:parts?.[2]===rawClick&&at<=now&&now-at<90*86400000?at:now};
  }
  if(click&&typeof document!=='undefined'){
    const value='fb.1.'+click.at+'.'+click.value,remaining=Math.floor((click.at+90*86400000-Date.now())/1000);
    if(value!==stored&&remaining>0)try{document.cookie='_fbc='+value+'; Path=/; Max-Age='+remaining+'; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');}catch{/* Blocked cookies must not stop registration. */}
  }
  const source=metaSource(search,path);
  journey=appendMarketingTouch(rememberedJourney(),source,Date.now(),rawClick?click?.at:undefined);
  first=journey.touches[0];last=journey.touches.at(-1);
  try{localStorage.setItem(marketingJourneyKey,marketingJourneyValue(journey));}catch{/* Storage blocking cannot prevent registration. */}
  const providerClick=['gclid','gbraid','wbraid','ttclid'].some(key=>new URLSearchParams(search).has(key));
  const observedAt=rawClick&&click?click.at:providerClick?Date.now():last?.observedAt?Date.parse(last.observedAt):Date.now();
  captureObservation({...source,observedAt:new Date(observedAt).toISOString()},search,fbcCookie());
  return {first,last};
}
export function marketingHeaders():Record<string,string>{
  if(typeof location==='undefined')return {};
  observeMarketingSource();
  return {...(last?{'X-Marketing-Source':metaSourceHeader(last)}:{}),...(first?{'X-Marketing-First-Source':metaSourceHeader(first)}:{}),...(failedCaptures.size?{'X-Marketing-Capture-State':'unconfirmed'}:{})};
}
export function marketingSourceSnapshot(){observeMarketingSource();return {first,last};}

export function currentMetaClick(){return click;}
