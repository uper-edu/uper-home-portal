import {useEffect,useRef,useState} from 'react';
import {enrollmentPost} from '../services/enrollmentSession';
import {enrollmentNoticeReason} from '../utils/enrollmentWhatsAppNotifications';
type Lang='en'|'id'|'zh';
type Status={available:boolean;state:'active'|'revoked'|'off';recent:{kind:string;state:string;at:string;reason?:string}[]};
export function EnrollmentOrderWhatsApp({orderId,language}:{orderId:string;language:Lang}){
 const t=(zh:string,en:string,id:string)=>language==='zh'?zh:language==='id'?id:en;
 const path='/api/enrollment/orders/'+encodeURIComponent(orderId)+'/whatsapp-updates';
 const [status,setStatus]=useState<Status>(),[busy,setBusy]=useState(false),[error,setError]=useState(false),[unknown,setUnknown]=useState(false),[pending,setPending]=useState<{nonce:string;href?:string}>();
 const lifetime=useRef(0),requestNonce=useRef<string|undefined>(undefined);
 async function read(){const at=lifetime.current;try{const r=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error();const value=await r.json();if(at!==lifetime.current)return;setStatus(value);setError(false);setUnknown(false);if(value.state==='active'){setPending(undefined);requestNonce.current=undefined;}}catch{if(at===lifetime.current)setError(true);}}
 useEffect(()=>{lifetime.current++;setStatus(undefined);setPending(undefined);setError(false);setUnknown(false);requestNonce.current=undefined;void read();const check=()=>void read();window.addEventListener('focus',check);return()=>{lifetime.current++;window.removeEventListener('focus',check);};},[path]);
 async function start(){
  if(busy||unknown)return;const at=lifetime.current;setBusy(true);setError(false);
  if(!requestNonce.current){const bytes=crypto.getRandomValues(new Uint8Array(24));requestNonce.current=btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_');}
  try{const result=await enrollmentPost(path+'/prepare',{nonce:requestNonce.current,language});if(at!==lifetime.current)return;const u=new URL(result.href);if(u.protocol!=='https:'||u.hostname!=='wa.me'||u.username||u.password)throw Error();setPending({nonce:requestNonce.current!,href:u.href});}
  catch{if(at===lifetime.current)setError(true);}finally{if(at===lifetime.current)setBusy(false);}
 }
 async function stop(){
  if(busy||unknown)return;const at=lifetime.current;setBusy(true);setError(false);
  try{const next=await enrollmentPost(path+'/stop',{});if(at===lifetime.current){setStatus(next);setPending(undefined);requestNonce.current=undefined;}}
  catch{if(at===lifetime.current){setUnknown(true);setError(true);}}finally{if(at===lifetime.current)setBusy(false);}
 }
 // An unavailable connection does not create a new obstacle or distract from payment.
 if(!status||!status.available&&status.state!=='active')return error?<p role="status" className="enrollment-journey-note">{t('暂时无法查询 WhatsApp 通知，报名和付款不受影响。','WhatsApp update status is unavailable. Enrollment and payment are unaffected.','Status notifikasi WhatsApp belum tersedia. Pendaftaran dan pembayaran tidak terpengaruh.')} <button type="button" className="enrollment-quiet" onClick={()=>void read()}>{t('刷新状态','Refresh status','Muat ulang status')}</button></p>:null;
 const latest=status.recent[0],states:Record<string,string>={queued:t('等待发送','Queued','Menunggu dikirim'),sending:t('正在发送','Sending','Sedang dikirim'),accepted:t('发送服务已接受，尚未确认送达','Accepted by provider; delivery not confirmed','Diterima layanan; pengantaran belum dikonfirmasi'),sent:t('已发出','Sent','Terkirim'),delivered:t('已送达','Delivered','Sampai'),read:t('已读','Read','Dibaca'),simulated:t('仅模拟，未实际发送','Simulated; not sent','Disimulasikan; tidak dikirim'),unknown:t('发送结果未知，请勿重复操作','Delivery unknown; do not repeat','Hasil belum diketahui; jangan ulangi'),failed:t('发送失败','Failed','Gagal'),cancelled:t('未发送','Not sent','Tidak dikirim'),suppressed:t('不满足发送条件','Not eligible for sending','Belum memenuhi syarat pengiriman')};
 return <section className="enrollment-order-mail" aria-label={t('WhatsApp 报名进展','WhatsApp enrollment updates','Pembaruan pendaftaran WhatsApp')}>
  <strong>{t('WhatsApp 报名进展','WhatsApp enrollment updates','Pembaruan pendaftaran WhatsApp')}</strong>
  <p role="status">{status.state==='active'?t('已为这笔报名开启通知。','Updates are enabled for this enrollment.','Notifikasi pendaftaran ini aktif.'):t('接收待付款、核款结果及重要变更，不含促销。仅通知报名联系人。','Receive payment progress and important changes, without promotions. Sent only to the enrollment contact.','Terima progres pembayaran dan perubahan penting tanpa promosi. Hanya dikirim kepada kontak pendaftaran.')}</p>
  {pending?.href&&<p>{t('请用报名时的联系人号码，在 WhatsApp 发送预填的确认消息，然后回到本页刷新状态。','Use the contact number on this enrollment to send the prefilled WhatsApp confirmation, then return and refresh the status.','Gunakan nomor kontak pendaftaran untuk mengirim pesan konfirmasi WhatsApp yang sudah diisi, lalu kembali dan muat ulang status.')}</p>}
  {error&&<p role="alert">{unknown?t('操作结果待核对，请先刷新状态。报名和付款不受影响。','The result needs checking. Refresh the status first. Enrollment and payment are unaffected.','Hasil perlu diperiksa. Muat ulang status dahulu. Pendaftaran dan pembayaran tidak terpengaruh.'):t('暂时未完成，请刷新状态或稍后重试。你可继续付款。','Not completed yet. Refresh the status or try later. You can continue paying.','Belum selesai. Muat ulang status atau coba nanti. Anda tetap dapat membayar.')}</p>}
  <div className="enrollment-order-mail-actions">
   {status.state!=='active'&&status.available&&!pending?.href&&<button type="button" className="enrollment-record-link" disabled={busy||unknown} onClick={()=>void start()}>{busy?t('正在准备…','Preparing…','Menyiapkan…'):t('接收这笔报名的通知','Receive updates for this enrollment','Terima notifikasi pendaftaran ini')}</button>}
   {pending?.href&&<a className="enrollment-record-link" href={pending.href} target="_blank" rel="noopener noreferrer">{t('到 WhatsApp 确认','Confirm in WhatsApp','Konfirmasi di WhatsApp')}</a>}
   {(pending||status.state==='active'||unknown)&&<button type="button" className="enrollment-quiet" disabled={busy} onClick={()=>void read()}>{t('刷新状态','Refresh status','Muat ulang status')}</button>}
   {status.state==='active'&&<button type="button" className="enrollment-quiet" disabled={busy||unknown} onClick={()=>void stop()}>{t('停止这笔报名的通知','Stop updates for this enrollment','Hentikan notifikasi pendaftaran ini')}</button>}
  </div>
  {latest&&<small>{t('最近通知：','Latest notice: ','Notifikasi terbaru: ')}{states[latest.state]??t('请联系顾问核查','Ask support to check','Minta tim memeriksa')}{latest.reason?' · '+enrollmentNoticeReason(latest.reason,language):''}</small>}
 </section>;
}
