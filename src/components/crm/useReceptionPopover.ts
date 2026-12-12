import {useCallback,useEffect,useId,useRef,useState} from 'react';

// Keep floating tools beside the list. Opening a tool must not reflow the conversation.
export function useReceptionPopover(placement:'list'|'end'='list'){
 const id=useId(), panel=useRef<HTMLDivElement>(null), trigger=useRef<HTMLButtonElement>(null);
 const anchor=useRef<HTMLButtonElement|null>(null);
 const [open,setOpen]=useState(false);
 const place=useCallback(()=>{
   const button=anchor.current??trigger.current,node=panel.current;
   if(!node||!button||!node.matches(':popover-open'))return;
   if(!button.isConnected){node.hidePopover();return}
   const bounds=button.getBoundingClientRect();
   const list=button.closest('.reception-list');
   const edge=list?.getBoundingClientRect().right??0;
   const side=placement==='list'&&edge+node.offsetWidth+20<=innerWidth;
   const x=side?edge+8:placement==='end'?bounds.right-node.offsetWidth:bounds.left;
   const y=side&&button===trigger.current
     ?(list?.querySelector('.reception-list-search')?.getBoundingClientRect().bottom??bounds.bottom)+6
     :side?bounds.top-5:bounds.bottom+6;
   node.style.left=Math.max(10,Math.min(x,innerWidth-node.offsetWidth-10))+'px';
   node.style.top=Math.max(10,Math.min(y,innerHeight-node.offsetHeight-10))+'px';
 },[placement]);
 useEffect(()=>{
   if(!open)return;
   const observer=new ResizeObserver(place);
   if(panel.current)observer.observe(panel.current);
   if(trigger.current)observer.observe(trigger.current);
   const scroll=(e:Event)=>{
     if(anchor.current&&(e.target as Element)?.classList?.contains('reception-list-scroll'))panel.current?.hidePopover();
     else place();
   };
   window.addEventListener('resize',place);
   window.addEventListener('scroll',scroll,true);
   return()=>{observer.disconnect();window.removeEventListener('resize',place);window.removeEventListener('scroll',scroll,true)};
 },[open,place]);
 function close(){
   panel.current?.hidePopover();
   (anchor.current?.isConnected?anchor.current:trigger.current)?.focus({preventScroll:true});
 }
 function onToggle(){
   const visible=!!panel.current?.matches(':popover-open');
   setOpen(visible);
   if(visible){
     place();
     panel.current!.scrollTop=0;
     if((anchor.current??trigger.current)?.matches(':focus-visible'))panel.current?.querySelector<HTMLElement>('[data-initial-focus]')?.focus({preventScroll:true});
   }else anchor.current=null;
 }
 return {id,panel,trigger,anchor,open,close,onToggle,place};
}
