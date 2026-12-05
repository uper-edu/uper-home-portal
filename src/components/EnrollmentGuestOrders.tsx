import {useEffect,useState} from 'react';
import {EnrollmentJourneyLink} from './EnrollmentJourneyLink';
/** A narrow browser-order continuation; never an email-wide order lookup. */
export function EnrollmentGuestOrders({language}:{language:'zh'|'en'|'id'}){
 const [order,setOrder]=useState<{id:string;level:string}|null>(null);
 useEffect(()=>{let active=true;const controller=new AbortController();const read=()=>{void fetch('/api/enrollment/guest-orders',{cache:'no-store',signal:controller.signal}).then(r=>r.ok?r.json():null).then(data=>{if(active)setOrder(data?.orders?.[0]??null);}).catch(()=>{});};read();window.addEventListener('focus',read);return ()=>{active=false;controller.abort();window.removeEventListener('focus',read);};},[]);
 if(!order)return null;
 const t=(zh:string,en:string,id:string)=>language==='zh'?zh:language==='id'?id:en;
 return <p className="enrollment-guest-resume"><span>{t('本浏览器的报名','Booking from this browser','Pendaftaran dari browser ini')} · {order.level}</span><EnrollmentJourneyLink className="enrollment-record-link" to={'/enrollment/payment?'+new URLSearchParams({lang:language,order:order.id})}>{t('继续当前报名','Continue this booking','Lanjutkan pendaftaran ini')} →</EnrollmentJourneyLink></p>;
}
