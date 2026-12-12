import {useLayoutEffect,useSyncExternalStore} from 'react';

const small='(max-width: 760px)';
function subscribe(fn:()=>void){
 const query=matchMedia(small);
 query.addEventListener('change',fn);
 return ()=>query.removeEventListener('change',fn);
}

export function useReceptionViewport(standalone:boolean){
 const mobile=useSyncExternalStore(subscribe,()=>matchMedia(small).matches,()=>false);
 useLayoutEffect(()=>{
   const view=window.visualViewport,scope=document.querySelector<HTMLElement>('.reception-workspace[data-standalone]');
   if(!view||!scope||!standalone||!mobile)return;
   const resize=()=>{
     if(view.scale!==1)return;
     scope.style.setProperty('--inbox-height',view.height+'px');
     scope.style.setProperty('--inbox-top',view.offsetTop+'px');
   };
   resize();
   view.addEventListener('resize',resize);view.addEventListener('scroll',resize);
   return ()=>{
     view.removeEventListener('resize',resize);view.removeEventListener('scroll',resize);
     scope.style.removeProperty('--inbox-height');scope.style.removeProperty('--inbox-top');
   };
 },[standalone,mobile]);
 return mobile;
}

let tick=0,clock:ReturnType<typeof setInterval>|undefined;
const listeners=new Set<()=>void>();
function watch(fn:()=>void){
 listeners.add(fn);
 if(!clock)clock=setInterval(()=>{if(!document.hidden){tick=Date.now();listeners.forEach(update=>update())}},1000);
 return ()=>{listeners.delete(fn);if(!listeners.size){clearInterval(clock);clock=undefined;tick=0}};
}
const idle=()=>()=>{};
export function useReceptionTick(now:number,active:boolean){
 return useSyncExternalStore(active?watch:idle,()=>active?Math.max(now,tick):now,()=>now);
}
