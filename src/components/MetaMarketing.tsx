import {useEffect,useState} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {createMetaPixel,type Pixel,type MetaPixelConfig} from '../services/metaPixel';
import {observeMarketingSource,currentMetaClassView} from '../services/metaMarketing';
import './meta-marketing.css';
declare global {interface Window {fbq?:Pixel;_fbq?:Pixel}}
const language=(value:string):'en'|'id'|'zh'=>value.startsWith('zh')?'zh':value.startsWith('en')?'en':'id';
export function MetaMarketing(){
 const {pathname,search}=useLocation();
 const [config,setConfig]=useState<MetaPixelConfig>();
 const [viewedClass,setViewedClass]=useState(currentMetaClassView);
 const [pixel]=useState(()=>createMetaPixel({get:()=>window.fbq,set:p=>{window.fbq=p;window._fbq=p;},eventId:()=>crypto.randomUUID(),location:()=>({path:location.pathname,search:location.search}),appendScript:(url,ready)=>{const script=document.createElement('script');script.src=url;script.async=true;script.onload=ready;document.head.appendChild(script);}}));
 useEffect(()=>{let active=true;fetch('/api/portal/marketing/config',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Meta configuration unavailable');return r.json();}).then(c=>{if(active)setConfig(c);}).catch(()=>{if(active)setConfig(undefined);});return()=>{active=false;};},[]);
 useEffect(()=>{const update=()=>setViewedClass(currentMetaClassView());window.addEventListener('uper-meta-class-view',update);return()=>window.removeEventListener('uper-meta-class-view',update);},[]);
 useEffect(()=>{observeMarketingSource(pathname,search);pixel.track(config,pathname,search,false,viewedClass);},[pixel,config,pathname,search,viewedClass]);
 useEffect(()=>()=>pixel.stop(),[pixel]);
 return null;
}
export function PrivacyPage(){
  const {i18n}=useTranslation(),lang=language(i18n.resolvedLanguage||i18n.language||'id');
  const content={
    zh:{title:'隐私与 Meta 广告衡量',intro:'UPER 由 PT UPER EDUCATION TECHNOLOGY 运营。我们使用你提交的资料提供咨询、测评、报名与付款核验服务。',source:'业务来源：你提交咨询或报名时，链接中的广告编号、UTM 和来源页面可作为 CRM 内部业务记录保存。它们不等于已核实的广告归因。',sharing:'Meta 广告衡量：公开页面使用 Meta Pixel 记录访问和课程浏览；服务端通过 Conversions API 分享已保存的报名意向（此阶段仅使用浏览器与广告标识）、首次有效客户登记、报名建单及首次足额核验的成交。联系方式按 Meta 要求规范化并哈希，并使用联系身份编号、客户 IP、浏览器及广告点击标识辅助匹配；哈希并不等于匿名。只使用提交联系信息者本人的资料，不使用代填学生信息。',limits:'不向 Meta 发送聊天正文、测评答案、学生姓名、银行账户或付款凭证。内部广告匹配资料最多保留180天；这不延长 Meta 的归因期限。财务和服务业务记录分别按其用途保存。',contact:'如需查询、更正或处理个人资料，请通过网站“联系我们”联系 UPER。'},
    en:{title:'Privacy and Meta ad measurement',intro:'UPER is operated by PT UPER EDUCATION TECHNOLOGY. We use submitted information to provide advice, assessments, enrollment and payment verification.',source:'Business sources: when you submit an enquiry or enrollment, ad identifiers, UTM parameters and the source page may be retained as internal CRM records. They do not by themselves prove ad attribution.',sharing:'Meta ad measurement: Meta Pixel records public page and course views. Conversions API shares saved enrollment intents (using browser and ad identifiers only at this stage), first valid customer registrations, enrollment order creation and first fully verified purchases. Contact details are normalized and hashed for matching, alongside a contact identifier, customer IP address, browser and ad-click identifiers; hashing is not anonymization. Only the submitting contact’s own details are used, not student details entered on someone else’s behalf.',limits:'We do not send chat text, assessment answers, student names, bank accounts or payment proofs to Meta. Internal ad-matching information is kept for at most 180 days; this does not extend Meta’s attribution windows. Financial and service records are retained separately for their business purposes.',contact:'For access, correction or requests about personal information, contact UPER through the website Contact page.'},
    id:{title:'Privasi dan pengukuran iklan Meta',intro:'UPER dioperasikan oleh PT UPER EDUCATION TECHNOLOGY. Data yang Anda kirim digunakan untuk konsultasi, asesmen, pendaftaran dan verifikasi pembayaran.',source:'Sumber bisnis: saat Anda mengirim konsultasi atau pendaftaran, ID iklan, parameter UTM dan halaman sumber dapat disimpan sebagai catatan internal CRM. Data tersebut sendiri bukan bukti atribusi iklan.',sharing:'Pengukuran iklan Meta: Meta Pixel mencatat kunjungan halaman publik dan tampilan kelas. Conversions API membagikan minat pendaftaran tersimpan (hanya memakai ID browser dan iklan pada tahap ini), pendaftaran pelanggan valid pertama, pembuatan pesanan dan pembelian pertama yang telah diverifikasi lunas. Kontak dinormalisasi dan diubah menjadi hash untuk pencocokan, bersama ID kontak, alamat IP pelanggan, ID browser dan klik iklan; hash bukan anonimisasi. Hanya kontak milik pengirim yang digunakan, bukan data siswa yang diisi atas nama orang lain.',limits:'Kami tidak mengirim isi percakapan, jawaban asesmen, nama siswa, rekening bank atau bukti pembayaran ke Meta. Data pencocokan iklan internal disimpan paling lama 180 hari; ini tidak memperpanjang jendela atribusi Meta. Catatan keuangan dan layanan disimpan terpisah sesuai tujuan bisnisnya.',contact:'Untuk akses, koreksi atau permintaan terkait data pribadi, hubungi UPER melalui halaman Kontak situs.'},
  }[lang];
  return <main className="meta-privacy-page"><h1>{content.title}</h1>{['intro','source','sharing','limits','contact'].map(key=><p key={key}>{content[key as keyof typeof content]}</p>)}
    <p><Link to={'/contact?lang='+lang}>{lang==='zh'?'联系我们':lang==='id'?'Hubungi kami':'Contact us'}</Link></p></main>;
}
