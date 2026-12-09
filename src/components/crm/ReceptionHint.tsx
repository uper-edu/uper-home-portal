import {useEffect,useId,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
/** Read-only explanation. Clicking never changes the selected conversation. */
export function ReceptionHint({label,explanation=label,children,tone='neutral'}:{label:string;explanation?:string;children:ReactNode;tone?:string}){
 const [open,setOpen]=useState(false),[pinned,setPinned]=useState(false),[position,setPosition]=useState({left:0,top:0}),[theme,setTheme]=useState('light');
 const trigger=useRef<HTMLButtonElement>(null),id=useId();
 function show(){const r=trigger.current?.getBoundingClientRect();setTheme(trigger.current?.closest('[data-theme]')?.getAttribute('data-theme')??'light');if(r)setPosition({left:Math.max(8,Math.min(window.innerWidth-280,r.left)),top:Math.max(8,Math.min(window.innerHeight-90,r.bottom+6))});setOpen(true);}
 useEffect(()=>{if(!open)return;const close=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();setPinned(false);setOpen(false);trigger.current?.focus();}};const outside=(e:PointerEvent)=>{if(!trigger.current?.contains(e.target as Node)){setPinned(false);setOpen(false);}};document.addEventListener('keydown',close);document.addEventListener('pointerdown',outside);return()=>{document.removeEventListener('keydown',close);document.removeEventListener('pointerdown',outside);};},[open]);
 return <><button ref={trigger} type="button" className="reception-hint-icon admin-status" data-tone={tone} aria-label={label} aria-describedby={open?id:undefined} aria-expanded={pinned} onMouseEnter={show} onMouseLeave={()=>{if(!pinned)setOpen(false);}} onFocus={show} onBlur={()=>{if(!pinned)setOpen(false);}} onClick={e=>{e.stopPropagation();if(pinned){setPinned(false);setOpen(false);}else{setPinned(true);show();}}}>{children}</button>{open&&createPortal(<span className="reception-icon-explanation" data-theme={theme} role="tooltip" id={id} style={position}>{explanation}</span>,document.body)}</>;
}
