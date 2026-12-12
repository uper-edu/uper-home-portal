import {useId,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {CircleHelp,List,X} from 'lucide-react';

export function AdminMetricHelp({title,label,closeLabel,triggerText,open,onOpen,children}:{
  title:string;label:string;closeLabel:string;triggerText?:string;open:boolean;onOpen:(value:boolean)=>void;children:ReactNode;
}){
  const id=useId(), trigger=useRef<HTMLButtonElement>(null), panel=useRef<HTMLDivElement>(null);
  const close=useRef<HTMLButtonElement>(null), changed=useRef(onOpen);
  changed.current=onOpen;
  const [theme,setTheme]=useState('light');
  useLayoutEffect(()=>{
    if(!open)return;
    const position=()=>{
      const button=trigger.current, box=panel.current;
      if(!button||!box)return;
      const r=button.getBoundingClientRect(), width=box.offsetWidth, height=box.offsetHeight;
      box.style.left=Math.max(8,Math.min(window.innerWidth-width-8,r.left))+'px';
      box.style.top=Math.max(8,Math.min(window.innerHeight-height-8,
        r.bottom+height+8<=window.innerHeight?r.bottom+6:r.top-height-6))+'px';
    };
    position();
    close.current?.focus({preventScroll:true});
    const outside=(event:PointerEvent)=>{
      const target=event.target as Node;
      if(!trigger.current?.contains(target)&&!panel.current?.contains(target))changed.current(false);
    };
    const escape=(event:KeyboardEvent)=>{
      if(event.key!=='Escape')return;
      event.preventDefault();
      event.stopPropagation();
      changed.current(false);
      trigger.current?.focus({preventScroll:true});
    };
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',escape,true);
    window.addEventListener('scroll',position,true);
    window.addEventListener('resize',position);
    const observer=new ResizeObserver(position);
    if(panel.current)observer.observe(panel.current);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('keydown',escape,true);
      window.removeEventListener('scroll',position,true);
      window.removeEventListener('resize',position);
      observer.disconnect();
    };
  },[open]);
  const dismiss=()=>{onOpen(false);trigger.current?.focus({preventScroll:true});};
  return <>
    <button type="button" ref={trigger} className="admin-metric-help-trigger" data-labeled={triggerText?true:undefined} aria-label={label} title={label}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open?id:undefined} onClick={event=>{
        event.stopPropagation();
        setTheme(trigger.current?.closest('[data-theme]')?.getAttribute('data-theme')??'light');
        if(open)dismiss();else onOpen(true);
      }}>{triggerText?<><List size={15} aria-hidden="true"/>{triggerText}</>:<CircleHelp size={16} aria-hidden="true"/>}</button>
    {open&&createPortal(<div ref={panel} id={id} role="dialog" aria-labelledby={id+'-title'}
      className="admin-metric-help-popover" data-theme={theme} data-admin-workspace="crm">
      <header><strong id={id+'-title'}>{title}</strong><button type="button" ref={close} className="admin-metric-help-trigger"
        aria-label={closeLabel} onClick={dismiss}><X size={17} aria-hidden="true"/></button></header>
      <div className="admin-metric-help-body">{children}</div>
    </div>,document.body)}
  </>;
}
