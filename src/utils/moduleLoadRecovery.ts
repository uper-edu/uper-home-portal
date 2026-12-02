/**
 * Recovery for page chunks that fail to download. A dropped connection can fail several chunks at
 * once, so a load is retried with growing gaps. Some browsers remember a failed module URL for the
 * life of the page; when retries cannot recover a page the visitor has not used yet, one guarded
 * reload starts a fresh module map. Pages already in use never reload by themselves, because that
 * could discard unsent entries; they show the existing error page instead.
 */
export const moduleRetryDelays=[500,1500,3000] as const;
const reloadKey='uper:module-load-reload';
const reloadWindowMs=60_000;

type Wait=(ms:number)=>Promise<unknown>;
const pause:Wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

export async function loadModuleWithRetry<T>(factory:()=>Promise<T>,delays:readonly number[]=moduleRetryDelays,wait:Wait=pause):Promise<T> {
  for(let attempt=0;;attempt++){
    try{
      return await factory();
    }catch(error){
      if(attempt>=delays.length)throw error;
      console.warn('[Module load] Retrying page resource',attempt+1);
      await wait(delays[attempt]);
    }
  }
}

type ReloadStorage=Pick<Storage,'getItem'|'setItem'>;
/** Allows one automatic reload per path in a short window, so a lasting outage cannot loop. */
export function claimModuleReload(storage:ReloadStorage,path:string,now=Date.now()) {
  try{
    const previous=JSON.parse(storage.getItem(reloadKey)??'null') as {path?:unknown;at?:unknown}|null;
    if(previous?.path===path&&typeof previous.at==='number'&&now-previous.at>=0&&now-previous.at<reloadWindowMs)return false;
    storage.setItem(reloadKey,JSON.stringify({path,at:now}));
    return storage.getItem(reloadKey)!==null;
  }catch{
    return false;
  }
}

let interacted=false;
/** Call once at startup. Records whether the visitor has started using the page. */
export function installModuleLoadRecovery(target:Window=window) {
  const mark=()=>{interacted=true;};
  for(const type of ['pointerdown','keydown'])target.addEventListener(type,mark,{capture:true,once:true,passive:true});
  // Vite skips a stylesheet it already tried, so a failed one is requested again here.
  target.addEventListener('vite:preloadError',event=>{
    const message=String(((event as Event&{payload?:{message?:unknown}}).payload?.message)??'');
    const href=message.match(/^Unable to preload CSS for (\S+)$/)?.[1];
    if(href)restoreStylesheet(target.document,href);
  });
}

export function restoreStylesheet(document:Document,href:string,delays:readonly number[]=moduleRetryDelays,attempt=0) {
  const link=document.createElement('link');
  link.rel='stylesheet';
  link.crossOrigin='';
  link.href=href;
  link.dataset.moduleRecovery='true';
  link.addEventListener('error',()=>{
    link.remove();
    if(attempt<delays.length)setTimeout(()=>restoreStylesheet(document,href,delays,attempt+1),delays[attempt]);
  });
  document.head.appendChild(link);
}

/** Retries a chunk, then reloads once if the visitor has not interacted with the page yet. */
export async function loadPageModule<T>(factory:()=>Promise<T>):Promise<T> {
  try{
    return await loadModuleWithRetry(factory);
  }catch(error){
    let storage:Storage|undefined;
    try{storage=window.sessionStorage;}catch{/* Storage can be blocked. */}
    if(!interacted&&storage&&claimModuleReload(storage,window.location.pathname)){
      window.location.reload();
      return new Promise<T>(()=>{});
    }
    throw error;
  }
}
