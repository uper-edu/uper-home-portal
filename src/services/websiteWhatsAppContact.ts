import {useLocation} from 'react-router-dom';
import {whatsAppReturnContext} from '../utils/publicWhatsAppEntry';
import {useEffect,useState} from 'react';

/** Read-only display; clicking a consultation link still resolves the latest destination on the server. */
export function useWebsiteWhatsAppContact(){
 const {search}=useLocation(),returning=whatsAppReturnContext(search);
 const [number,setNumber]=useState<string|null>(null);
 useEffect(()=>{
  let current:AbortController|undefined;
  const read=async()=>{
   current?.abort();const request=new AbortController();current=request;
   try{
    const response=await fetch('/api/public/whatsapp/website'+(returning!==undefined?'?'+new URLSearchParams({returnContext:returning}):''),{cache:'no-store',signal:AbortSignal.any([request.signal,AbortSignal.timeout(10000)])});
    if(!response.ok)throw Error('website_whatsapp_unavailable');
    const value=await response.json();
    if(!request.signal.aborted)setNumber(typeof value.displayNumber==='string'&&/^\+[0-9 -]{6,30}$/.test(value.displayNumber)?value.displayNumber:null);
   }catch{if(!request.signal.aborted)setNumber(null);}
  };
  void read();window.addEventListener('focus',read);
  return()=>{current?.abort();window.removeEventListener('focus',read);};
 },[returning]);
 return number;
}
