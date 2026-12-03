import {useEffect,useRef,useState} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {metaPolicyVersion} from '../utils/metaConversions';
import {createMetaPixel,metaPublicLocation,type Pixel} from '../services/metaPixel';
import {locallyBlockMeta,metaChoiceSaved,metaLocallyBlocked,observeMarketingSource,currentMetaClick,clearMetaBrowserIdentifiers,currentMetaClassView,reconcileMetaChoice} from '../services/metaMarketing';
import './meta-marketing.css';

type Choice='unknown'|'accepted'|'rejected'|'revoked';
type Config={enabled:boolean;pixelEnabled?:boolean;mode:string;datasetId:string;policyVersion:string;choice:Choice};
declare global {interface Window {fbq?:Pixel;_fbq?:Pixel}}
let runtime:ReturnType<typeof createMetaPixel>|undefined;
function pixelRuntime(){
  return runtime??=createMetaPixel({get:()=>window.fbq,set:pixel=>{window.fbq=pixel;window._fbq=pixel;},eventId:()=>crypto.randomUUID(),location:()=>({path:location.pathname,search:location.search}),appendScript:(url,ready)=>{
    const script=document.createElement('script');script.async=true;script.src=url;script.onload=ready;script.dataset.uperMeta='true';document.head.appendChild(script);
  }});
}
export function suspendMetaPixel(){runtime?.stop();}
const text={
 en:{title:'Meta ad measurement',description:'Allow UPER to share visits and confirmed enquiries or purchases with Meta to measure ads? Contact details you submit for yourself are hashed before sharing. This choice controls Meta only; you can decline and still chat or enroll.',accept:'Allow Meta measurement',reject:'Decline',revoke:'Withdraw permission',manage:'Ad privacy',privacy:'Privacy details',close:'Close',saved:'Your choice is saved.',error:'Your choice could not be confirmed. Page tracking is paused. Please retry.',unknown:'Not enabled',accepted:'Allowed',rejected:'Declined',revoked:'Withdrawn'},
 id:{title:'Pengukuran iklan Meta',description:'Izinkan UPER membagikan kunjungan serta konsultasi atau pembelian terkonfirmasi kepada Meta untuk mengukur iklan? Kontak milik Anda yang Anda kirim diubah menjadi hash sebelum dibagikan. Pilihan ini hanya mengatur Meta; Anda tetap dapat berkonsultasi dan mendaftar jika menolak.',accept:'Izinkan pengukuran Meta',reject:'Tolak',revoke:'Tarik izin',manage:'Privasi iklan',privacy:'Detail privasi',close:'Tutup',saved:'Pilihan Anda tersimpan.',error:'Pilihan belum dapat dikonfirmasi. Pelacakan halaman dijeda. Silakan coba lagi.',unknown:'Belum diaktifkan',accepted:'Diizinkan',rejected:'Ditolak',revoked:'Izin ditarik'},
 zh:{title:'Meta 广告衡量',description:'是否允许 UPER 向 Meta 分享页面访问、已确认咨询及成交，用于衡量广告效果？仅使用你本人提交的联系方式，分享前会进行哈希处理。本选择只控制 Meta；拒绝不影响咨询和报名。',accept:'允许 Meta 广告衡量',reject:'拒绝',revoke:'撤回授权',manage:'广告隐私',privacy:'隐私说明',close:'关闭',saved:'你的选择已保存。',error:'尚未确认保存结果，页面追踪已暂停，请重试。',unknown:'尚未启用',accepted:'已允许',rejected:'已拒绝',revoked:'已撤回'},
};
const language=(s:string)=>s.startsWith('zh')?'zh':s.startsWith('id')?'id':'en';
export function MetaMarketing(){
  const {pathname,search}=useLocation(),{i18n}=useTranslation(),lang=language(i18n.resolvedLanguage||i18n.language||'id'),t=text[lang];
  const [config,setConfig]=useState<Config>(),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const [viewedClass,setViewedClass]=useState(currentMetaClassView);
  const choiceVersion=useRef(0);
  const publicPage=metaPublicLocation(pathname,search),privacyPage=pathname==='/privacy';
  useEffect(()=>{observeMarketingSource(pathname,search);},[pathname,search]);
  useEffect(()=>{const update=()=>setViewedClass(currentMetaClassView());window.addEventListener('uper-meta-class-view',update);update();return ()=>window.removeEventListener('uper-meta-class-view',update);},[]);
  useEffect(()=>{if(notice!==t.saved)return;const timer=setTimeout(()=>setNotice(''),3500);return ()=>clearTimeout(timer);},[notice,t.saved]);
  useEffect(()=>{
    if(!publicPage&&!privacyPage){suspendMetaPixel();return;}
    let alive=true;
    const load=async()=>{const version=choiceVersion.current;try{const response=await fetch('/api/portal/marketing/config',{cache:'no-store',signal:AbortSignal.timeout(10000)});
      if(!response.ok)throw Error('unavailable');const result=await response.json();
      if(alive&&version===choiceVersion.current){reconcileMetaChoice(result.choice);setConfig(result);}
    }catch{if(alive){suspendMetaPixel();setConfig(undefined);}}};
    void load();const timer=setInterval(()=>void load(),15000);
    const onChoice=()=>{if(metaLocallyBlocked())suspendMetaPixel();void load();};
    const onStorage=(e:StorageEvent)=>{if(e.key==='uper_meta_choice_state')onChoice();};
    const onOpen=()=>setOpen(true);
    window.addEventListener('storage',onStorage);window.addEventListener('uper-meta-choice',onChoice);window.addEventListener('uper-meta-manage',onOpen);
    return ()=>{alive=false;clearInterval(timer);window.removeEventListener('storage',onStorage);window.removeEventListener('uper-meta-choice',onChoice);window.removeEventListener('uper-meta-manage',onOpen);};
  },[publicPage,privacyPage,pathname]);
  useEffect(()=>{
    pixelRuntime().track(config,pathname,search,metaLocallyBlocked(),viewedClass);
  },[config,pathname,search,publicPage,viewedClass]);
  async function choose(choice:Exclude<Choice,'unknown'>){
    if(busy)return;setBusy(true);setNotice('');choiceVersion.current++;
    // A rejection stops the browser immediately, even if saving is temporarily unavailable.
    if(choice!=='accepted'){suspendMetaPixel();locallyBlockMeta();clearMetaBrowserIdentifiers();}
    const getCookie=(name:string)=>document.cookie.split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1);
    const click=currentMetaClick();
    const fbc=click?'fb.1.'+click.at+'.'+click.value:getCookie('_fbc');
    try{
      const response=await fetch('/api/portal/marketing/consent',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({choice,policyVersion:metaPolicyVersion,...(choice==='accepted'?{fbp:getCookie('_fbp'),fbc}:{})}),signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw Error('unavailable');const result=await response.json();
      setConfig(previous=>previous?{...previous,choice:result.choice}:undefined);metaChoiceSaved(result.choice);setNotice(t.saved);setOpen(false);
      if(choice!=='accepted')for(const name of ['_fbp','_fbc']){
        document.cookie=name+'=; Max-Age=0; Path=/';
        const host=location.hostname;if(host.includes('.'))document.cookie=name+'=; Max-Age=0; Path=/; Domain=.'+host;
      }
    }catch{suspendMetaPixel();locallyBlockMeta();setNotice(t.error);}finally{setBusy(false);}
  }
  if(!publicPage&&!privacyPage)return null;
  const show=open||!!(config?.pixelEnabled||config?.enabled)&&config?.choice==='unknown';
  return <>
    {!show&&<button className={'meta-privacy-entry'+(pathname.startsWith('/enrollment/')?' meta-privacy-entry--above-actions':'')} type="button" onClick={()=>{setOpen(true);setNotice('');}}>{t.manage}</button>}
    {show&&<section className="meta-consent" aria-labelledby="meta-consent-title" aria-busy={busy}>
      <div className="meta-consent-copy"><h2 id="meta-consent-title">{t.title}</h2><p>{t.description}</p><Link to={'/privacy?lang='+lang}>{t.privacy}</Link>
        {config&&config.choice!=='unknown'&&<p>{t[config.choice]}</p>}
      </div>
      <div className="meta-consent-actions"><button type="button" disabled={busy||!config||config.choice==='accepted'} onClick={()=>void choose('accepted')}>{t.accept}</button>
        <button type="button" disabled={busy||!config} onClick={()=>void choose(config?.choice==='accepted'?'revoked':'rejected')}>{config?.choice==='accepted'?t.revoke:t.reject}</button>
        {config?.choice!=='unknown'&&<button type="button" disabled={busy} onClick={()=>setOpen(false)}>{t.close}</button>}</div>
    </section>}
    {notice&&<p className="meta-choice-feedback" role="status">{notice}</p>}
  </>;
}
export function PrivacyPage(){
  const {i18n}=useTranslation(),lang=language(i18n.resolvedLanguage||i18n.language||'id'),t=text[lang];
  const content={
    zh:{title:'隐私与 Meta 广告衡量',intro:'UPER 由 PT UPER EDUCATION TECHNOLOGY 运营。我们使用你提交的资料提供咨询、测评、报名与付款核验服务；这些服务不要求你接受 Meta 广告衡量。',source:'业务来源：你提交咨询或报名时，链接中的广告编号、UTM 和来源页面可作为 CRM 内部业务记录保存。它们不等于已核实的广告归因。',sharing:'选择允许后：公开页面使用 Meta Pixel 记录访问和课程浏览；服务端通过 Conversions API 分享首次有效客户登记、报名建单及首次足额核验的成交。联系方式按 Meta 要求规范化并哈希，哈希仍用于匹配，并不等于匿名。只使用提交联系信息者本人的资料，不使用代填学生信息。',limits:'不向 Meta 发送聊天正文、测评答案、学生姓名、银行账户或付款凭证。内部广告匹配资料最多保留180天；这不延长 Meta 的归因期限。财务和服务业务记录分别按其用途保存。',choice:'未选择或拒绝时，不启用 Meta 追踪。撤回后停止后续发送并清理相关匹配标识；已发送至 Meta 的数据不能通过本按钮收回。',other:'本选择只控制 Meta，不控制现有 Google Analytics 分析。Google Analytics 仍按网站现有配置运行；不会因为拒绝 Meta 而自动关闭。',contact:'如需查询、更正或处理个人资料，请通过网站“联系我们”联系 UPER。'},
    en:{title:'Privacy and Meta ad measurement',intro:'UPER is operated by PT UPER EDUCATION TECHNOLOGY. We use submitted information to provide advice, assessments, enrollment and payment verification. These services do not require permission for Meta ad measurement.',source:'Business sources: when you submit an enquiry or enrollment, ad identifiers, UTM parameters and the source page may be retained as internal CRM records. They do not by themselves prove ad attribution.',sharing:'If you allow measurement: Meta Pixel records public page and course views. Conversions API shares first valid customer registrations, enrollment order creation and first fully verified purchases. Contact details are normalized and hashed for matching; hashing is not anonymization. Only the submitting contact’s own details are used, not student details entered on someone else’s behalf.',limits:'We do not send chat text, assessment answers, student names, bank accounts or payment proofs to Meta. Internal ad-matching information is kept for at most 180 days; this does not extend Meta’s attribution windows. Financial and service records are retained separately for their business purposes.',choice:'Meta tracking stays off until you allow it. Declining or withdrawing stops future sharing and removes related matching identifiers. This control cannot recall information already sent to Meta.',other:'This choice controls Meta only, not the existing Google Analytics integration. Google Analytics continues under the website’s existing configuration and is not automatically disabled when Meta is declined.',contact:'For access, correction or requests about personal information, contact UPER through the website Contact page.'},
    id:{title:'Privasi dan pengukuran iklan Meta',intro:'UPER dioperasikan oleh PT UPER EDUCATION TECHNOLOGY. Data yang Anda kirim digunakan untuk konsultasi, asesmen, pendaftaran dan verifikasi pembayaran. Layanan ini tidak mensyaratkan izin pengukuran iklan Meta.',source:'Sumber bisnis: saat Anda mengirim konsultasi atau pendaftaran, ID iklan, parameter UTM dan halaman sumber dapat disimpan sebagai catatan internal CRM. Data tersebut sendiri bukan bukti atribusi iklan.',sharing:'Jika Anda mengizinkan: Meta Pixel mencatat kunjungan halaman publik dan tampilan kelas. Conversions API membagikan pendaftaran pelanggan valid pertama, pembuatan pesanan dan pembelian pertama yang telah diverifikasi lunas. Kontak dinormalisasi dan diubah menjadi hash untuk pencocokan; hash bukan anonimisasi. Hanya kontak milik pengirim yang digunakan, bukan data siswa yang diisi atas nama orang lain.',limits:'Kami tidak mengirim isi percakapan, jawaban asesmen, nama siswa, rekening bank atau bukti pembayaran ke Meta. Data pencocokan iklan internal disimpan paling lama 180 hari; ini tidak memperpanjang jendela atribusi Meta. Catatan keuangan dan layanan disimpan terpisah sesuai tujuan bisnisnya.',choice:'Pelacakan Meta tetap mati sampai Anda mengizinkan. Penolakan atau penarikan izin menghentikan pengiriman berikutnya dan menghapus pengenal pencocokan terkait. Kontrol ini tidak dapat menarik kembali data yang sudah dikirim ke Meta.',other:'Pilihan ini hanya mengatur Meta, bukan integrasi Google Analytics yang sudah ada. Google Analytics tetap berjalan sesuai konfigurasi situs dan tidak otomatis mati ketika Meta ditolak.',contact:'Untuk akses, koreksi atau permintaan terkait data pribadi, hubungi UPER melalui halaman Kontak situs.'},
  }[lang];
  return <main className="meta-privacy-page"><h1>{content.title}</h1>{['intro','source','sharing','limits','choice','other','contact'].map(key=><p key={key}>{content[key as keyof typeof content]}</p>)}
    <button className="enrollment-outline" onClick={()=>window.dispatchEvent(new Event('uper-meta-manage'))}>{t.manage}</button><p><Link to={'/contact?lang='+lang}>{lang==='zh'?'联系我们':lang==='id'?'Hubungi kami':'Contact us'}</Link></p></main>;
}
