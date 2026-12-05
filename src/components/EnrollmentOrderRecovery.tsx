import {useEffect,useRef,useState} from 'react';
import {Link,useNavigate,useSearchParams} from 'react-router-dom';
import {enrollmentCopy} from '../utils/enrollmentCatalog';
import {enrollmentPost} from '../services/enrollmentSession';
import {enrollmentRecoveryDestination} from '../utils/enrollmentOrderRecovery';
export function EnrollmentOrderRecovery({language}:{language:'zh'|'en'|'id'}){
 const [params]=useSearchParams(),navigate=useNavigate(),id=params.get('order')??'',details=params.get('details')==='1',preferPayment=!details&&params.get('next')!=='details',view=params.get('view')??'',target=params.get('target')??'';
 const [token]=useState(()=>new URLSearchParams(window.location.hash.slice(1)).get('token')??'');
 const [state,setState]=useState<'checking'|'ready'|'saving'|'error'>('checking'),busy=useRef(false),active=useRef(true);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 const t=(copy:readonly[string,string,string])=>enrollmentCopy(language,copy);
 const fallback='/enrollment/mine?'+new URLSearchParams({lang:language,...(/^[a-f0-9-]{36}$/.test(id)?{order:id}:{})});
 useEffect(()=>{
   // The bearer stays in this component's memory, never in a query, storage, analytics or referrer.
   window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search);
   const controller=new AbortController();
   if(!/^[a-f0-9-]{36}$/.test(id)){setState('error');return ()=>controller.abort();}
   // Authenticated landing diagnostics contain no token or contact details. Observation grants no access.
   const observation=token?enrollmentPost('/api/enrollment/order-access/observe',{orderId:id,token}).catch(()=>null):Promise.resolve(null);
   fetch('/api/enrollment/orders/'+id,{cache:'no-store',signal:controller.signal}).then(async response=>{
     if(controller.signal.aborted)return;
     if(response.ok){const order=await response.json();await observation;if(!controller.signal.aborted)navigate(enrollmentRecoveryDestination(id,language,order,preferPayment,view,target),{replace:true});}
     else {const observed=await observation;if(!controller.signal.aborted)setState(token&&!observed?.expired?'ready':'error');}
   }).catch(()=>{if(!controller.signal.aborted)setState(token?'ready':'error');});
   return ()=>controller.abort();
 },[id,language,token,preferPayment,view,target,navigate]);
 const recover=async()=>{
   if(busy.current)return;busy.current=true;setState('saving');
   try{const data=await enrollmentPost('/api/enrollment/order-access/recover',{orderId:id,token,language,details});
     if(typeof data?.destination!=='string'||!/^\/enrollment\/(mine|payment)\?/.test(data.destination))throw Error('Invalid destination');
     if(active.current)navigate(data.destination,{replace:true});
   }catch{if(active.current)setState('error');}finally{busy.current=false;}
 };
 return <section className="enrollment-screen enrollment-support enrollment-access">
   <h1>{t(['查看您的报名','Open your enrollment','Buka pendaftaran Anda'])}</h1>
   {state==='checking'?<p role="status">{t(['正在检查访问权限…','Checking access…','Memeriksa akses…'])}</p>:state==='error'?<>
     <p role="alert">{t(['链接无效、已过期或暂时无法打开。您仍可验证邮箱后查看报名。','This link is invalid, expired or temporarily unavailable. You can still verify your email to view your enrollment.','Tautan tidak valid, kedaluwarsa, atau sementara tidak dapat dibuka. Anda tetap dapat memverifikasi email untuk melihat pendaftaran.'])}</p>
     <Link className="enrollment-primary" to={fallback}>{t(['验证邮箱并查看报名','Verify email and view enrollment','Verifikasi email dan lihat pendaftaran'])}</Link>
   </>:<>
     <p>{t(['此邮件链接仅用于查看这一笔报名，不会开放邮箱下的其他报名。请勿转发。','This email link opens only this enrollment, not other enrollments under your email. Keep it private.','Tautan email ini hanya membuka pendaftaran ini, bukan pendaftaran lain pada email Anda. Jangan bagikan tautan ini.'])}</p>
     <button type="button" className="enrollment-primary" onClick={()=>void recover()} disabled={state==='saving'}>{state==='saving'?t(['正在打开…','Opening…','Membuka…']):t(['继续查看报名','Continue to enrollment','Lanjut ke pendaftaran'])}</button>
   </>}
 </section>;
}
