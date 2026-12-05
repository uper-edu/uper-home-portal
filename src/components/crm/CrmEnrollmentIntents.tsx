import {metaDiagnosticLabel} from '../../utils/metaDiagnosticLabels';
import {useEffect,useMemo,useState} from 'react';
import {AdminContentNav} from '../admin/AdminContentNav';
import {AdminPageHeader} from '../admin/AdminPageHeader';
import {AdminSearchField} from '../admin/AdminSearchField';
import {AdminSingleSelect} from '../admin/AdminSingleSelect';
import {AdminListState,AdminListTable} from '../admin/AdminList';
import {AdminRecordEntry} from '../admin/AdminListControl';
import {AdminRecordHeader} from '../admin/AdminRecordHeader';
import {AdminRecordRow,AdminRecordSidebar,AdminRecordTitle} from '../admin/AdminRecordWorkspace';
import {AdminDisclosure} from '../admin/AdminDisclosure';
import type {CrmLanguage} from '../../utils/crmLanguage';
import type {EnrollmentIntentAnalytics,EnrollmentIntentRecord,EnrollmentIntentReport} from '../../utils/enrollmentIntent';
import {formatCrmOperatingTime,viewerTimeZone} from '../../utils/crmOperatingTime';
import './crm-enrollment-intents.css';
const text=(lang:CrmLanguage,zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
const base='/crm?tab=leads&customerArea=preverification';
const stamp=(value:string|null)=>value?formatCrmOperatingTime(value,viewerTimeZone()):'—';
function useReport(){
 const [data,setData]=useState<EnrollmentIntentReport|null>(null),[error,setError]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{const controller=new AbortController();setError(false);const params=new URLSearchParams({stage:'all'});const page=new URLSearchParams(location.search);for(const key of ['from','to','level','format']){const value=page.get('intent'+key[0].toUpperCase()+key.slice(1));if(value)params.set(key,value);}void fetch('/api/crm/enrollment/application-intents?'+params,{signal:controller.signal}).then(async r=>{if(!r.ok)throw Error();return r.json();}).then(setData).catch(e=>{if(e.name!=='AbortError')setError(true);});return()=>controller.abort();},[revision]);
 return {data,error,retry:()=>setRevision(x=>x+1)};
}
export function CrmCustomerAreas({lang,pending,onNavigate,canAnalyze=false}:{lang:CrmLanguage;pending:boolean;canAnalyze?:boolean;onNavigate:(href:string)=>void}){
 const [count,setCount]=useState<number|null>(null);
 useEffect(()=>{const controller=new AbortController();void fetch('/api/crm/enrollment/application-intents?summary=1',{signal:controller.signal}).then(async r=>r.ok?r.json():null).then(r=>{if(r)setCount(r.summary.pending);}).catch(()=>{});return()=>controller.abort();},[]);
 return <AdminContentNav label={text(lang,'客户视图','Customer views','Tampilan pelanggan')} items={[
  {href:'/crm?tab=leads',label:text(lang,'客户工作列表','Customer worklist','Daftar kerja pelanggan'),current:!pending},
  {href:base,label:text(lang,'邮箱待验证','Email verification pending','Menunggu verifikasi email')+(count===null?'':` · ${count}`),current:pending},
  ...(canAnalyze?[{href:'/crm?tab=dashboard&dashboardTopic=acquisition',label:text(lang,'报名转化分析','Enrollment conversion analysis','Analisis konversi pendaftaran'),current:false}]:[]),
 ]} onNavigate={onNavigate}/>;
}
const eventWords:Record<string,readonly string[]>={pending:['待发送','Pending','Menunggu'],sending:['发送中','Sending','Mengirim'],accepted:['API已接受','API accepted','Diterima API'],simulated:['已模拟','Simulated','Simulasi'],suppressed:['未满足条件','Not eligible','Tidak memenuhi syarat'],unknown:['结果未知','Outcome unknown','Hasil tidak diketahui'],rejected:['已拒绝','Rejected','Ditolak'],failed:['失败','Failed','Gagal'],expired:['已过期','Expired','Kedaluwarsa'],cancelled:['已取消','Cancelled','Dibatalkan']};
const stageWords={pending:['待验证邮箱','Email pending','Email belum diverifikasi'],timeout:['超时未验证','Verification overdue','Verifikasi melewati waktu'],identity_pending:['身份待核对','Identity review','Tinjauan identitas'],verified:['邮箱已验证','Email verified','Email terverifikasi'],ordered:['已建单','Order created','Pesanan dibuat'],superseded:['已被新提交替代','Replaced submission','Digantikan pengajuan baru']} as const;
const mailWords={not_requested:['尚未请求发送','Not requested','Belum diminta'],accepted:['邮件服务已接受','Accepted by email service','Diterima layanan email'],simulated:['模拟发送','Simulated','Simulasi'],rejected:['发送失败','Delivery rejected','Pengiriman ditolak'],unknown:['发送结果未知','Delivery unknown','Hasil pengiriman tidak diketahui'],waiting:['等待发送','Waiting','Menunggu']} as const;
const word=(lang:CrmLanguage,words:readonly string[])=>words[lang==='zh'?0:lang==='id'?2:1]??words[0];
function Stage({record,lang}:{record:EnrollmentIntentRecord;lang:CrmLanguage}){return <span className="admin-status" data-emphasis data-tone={record.state==='timeout'?'warning':record.state==='identity_pending'?'warning':record.verifiedAt?'success':'info'}>{word(lang,stageWords[record.state])}</span>;}
export function CrmEnrollmentIntents({lang,isLight}:{lang:CrmLanguage;isLight:boolean}){
 const {data,error,retry}=useReport(),[search,setSearch]=useState(''),[stage,setStage]=useState(()=>new URLSearchParams(location.search).get('intentStage')||'pending'),[mail,setMail]=useState('all');
 const [selected,setSelected]=useState(()=>new URLSearchParams(location.search).get('intent'));
 useEffect(()=>{const pop=()=>setSelected(new URLSearchParams(location.search).get('intent'));addEventListener('popstate',pop);return()=>removeEventListener('popstate',pop);},[]);
 const choose=(id:string|null)=>{const url=new URL(location.href);if(id)url.searchParams.set('intent',id);else url.searchParams.delete('intent');history.pushState({},'',url);setSelected(id);};
 const rows=data?.records??[];
 const dimension=new URLSearchParams(location.search).get('intentDimension'),dimensionValue=new URLSearchParams(location.search).get('intentValue');
 const filtered=useMemo(()=>rows.filter(r=>(!dimension||!dimensionValue||intentDimension(r,dimension)===dimensionValue)&&(stage==='all'||stage==='pending'&&!r.verifiedAt||stage==='timeout'&&r.state==='timeout'||stage==='verified'&&!!r.verifiedAt)&&
  (mail==='all'||mail==='accepted'&&['accepted','simulated'].includes(r.mailState)||r.mailState===mail)&&
  (!search||[r.customerName,r.email,r.phone,r.classTitle,r.businessNumber].join(' ').toLowerCase().includes(search.toLowerCase()))),[rows,stage,mail,search,dimension,dimensionValue]);
 const groups=[...new Map(filtered.map(r=>[r.customerId,filtered.filter(x=>x.customerId===r.customerId)])).values()];
 const record=rows.find(r=>r.id===selected);
 const label=text(lang,'邮箱待验证','Email verification pending','Menunggu verifikasi email');
 const filters=<div className="intent-filters"><AdminSearchField label={text(lang,'搜索姓名、邮箱、电话或班次','Search name, email, phone or class','Cari nama, email, telepon atau kelas')} placeholder={text(lang,'姓名、邮箱、电话、班次','Name, email, phone, class','Nama, email, telepon, kelas')} value={search} onChange={setSearch}/>
  <AdminSingleSelect {...{lang,isLight}} label={text(lang,'验证状态','Verification status','Status verifikasi')} value={stage} onChange={setStage} options={[
   {value:'pending',label:text(lang,'待验证（含超时）','Pending, including overdue','Menunggu, termasuk terlambat')},{value:'timeout',label:word(lang,stageWords.timeout)},
   {value:'verified',label:text(lang,'已验证／已建单','Verified / ordered','Terverifikasi / dipesan')},{value:'all',label:text(lang,'所有提交','All submissions','Semua pengajuan')}]}/>
  <AdminSingleSelect {...{lang,isLight}} label={text(lang,'验证码发送','Code delivery','Pengiriman kode')} value={mail} onChange={setMail} options={['all','accepted','rejected','unknown','not_requested'].map(value=>({value,label:value==='all'?text(lang,'所有发送结果','All delivery results','Semua hasil pengiriman'):word(lang,mailWords[value as keyof typeof mailWords])}))}/></div>;
 return <section className="intent-workspace">
  {!selected&&<AdminPageHeader title={label} subtitle={text(lang,'用户主动提交报名资料后保存在这里；验证成功后关联正式客户。','Explicit enrollment submissions are saved here and linked to a customer after verification.','Pengajuan pendaftaran disimpan di sini dan ditautkan ke pelanggan setelah verifikasi.')} actions={<button className="crm-work-button" onClick={retry}>{text(lang,'刷新','Refresh','Perbarui')}</button>}/>}
  {error&&<AdminListState lang={lang} state="error" onRetry={retry}/>}
  {!data&&!error&&<AdminListState lang={lang} state="loading"/>}
  {data&&!selected&&<><div className="intent-metrics">{[[text(lang,'待验证客户','Pending contacts','Kontak menunggu'),data.summary.pending],[text(lang,'发送失败','Delivery rejected','Pengiriman ditolak'),data.summary.failed],[text(lang,'结果未知','Delivery unknown','Hasil tidak diketahui'),data.summary.unknown],[text(lang,'超过24小时','Over 24 hours','Lebih dari 24 jam'),data.summary.timeout]].map(([name,value])=><div key={name}><span>{name}</span><strong>{value}</strong></div>)}</div>
   <p className="intent-note">{text(lang,'待验证资料不等于有效客户，不计入销售分配和正式 Lead；邮件服务接受不代表已到达收件箱。本轮仅标记超时，不自动删除。','Pending details are not qualified customers or Meta Leads. Email acceptance does not prove inbox delivery. Overdue details are retained.','Data menunggu bukan pelanggan valid atau Meta Lead. Penerimaan layanan email bukan bukti masuk kotak masuk. Data terlambat tetap disimpan.')}</p>
   {dimension&&dimensionValue&&<p className="intent-note">{text(lang,'已下钻维度','Filtered dimension','Dimensi terpilih')}: {dimension} · {dimensionValue}</p>}{filters}{groups.length?<AdminListTable label={label} headers={[text(lang,'客户／联系方式','Contact','Kontak'),text(lang,'报名意向','Enrollment intent','Minat pendaftaran'),text(lang,'验证状态','Verification','Verifikasi'),text(lang,'验证码发送','Code delivery','Pengiriman kode'),text(lang,'提交时间','Submitted','Diajukan'),text(lang,'来源','Source','Sumber')]}>
    {groups.map(group=>{const r=group[0];return <tr key={r.customerId}><td><AdminRecordEntry onClick={()=>choose(r.id)}>{r.customerName}</AdminRecordEntry><small>{r.email}<br/>{r.phone}</small></td><td>{r.classTitle}<small>{group.length} {text(lang,'条意向','intents','minat')}{r.forAnother?' · '+text(lang,'代报名','For another learner','Untuk siswa lain'):''}</small></td><td><Stage record={r} lang={lang}/></td><td><span className="admin-status" data-tone={r.mailState==='rejected'?'danger':r.mailState==='unknown'?'warning':'neutral'}>{word(lang,mailWords[r.mailState])}</span><small>{r.attempts} {text(lang,'次发送请求','send attempts','percobaan kirim')}</small></td><td>{stamp(r.createdAt)}</td><td>{r.source}</td></tr>;})}
   </AdminListTable>:<AdminListState lang={lang} state="empty"/>}
   <p className="intent-note">{text(lang,'按待验证联系方式组合去重；同一客户的多次选课保留为独立意向，资料一致不代表身份已核实。','Grouped by submitted contact details; different class intents remain separate. Matching details do not establish identity.','Dikelompokkan berdasarkan data kontak; minat kelas berbeda tetap terpisah. Data sama bukan bukti identitas.')}</p>
  </>}
  {data&&selected&&(record?<div className="intent-record-layout">
   <AdminRecordSidebar id="intent-records" title={label} count={rows.length} selectedId={record.id} busyLabel={text(lang,'正在加载','Loading','Memuat')} back={{label:text(lang,'返回列表','Back to list','Kembali ke daftar'),onClick:()=>choose(null)}} filters={<></>}>
    {rows.map(r=><AdminRecordRow key={r.id} selected={r.id===record.id} name={r.customerName} title={r.classTitle} onClick={()=>choose(r.id)} meta={<>{r.classTitle}<Stage record={r} lang={lang}/></>}/>)}</AdminRecordSidebar>
   <article className="intent-detail"><AdminRecordHeader title={<AdminRecordTitle title={record.customerName} status={<Stage record={record} lang={lang}/>} meta={record.classTitle}/>}/>
    <dl className="intent-fields">{[[text(lang,'邮箱','Email','Email'),record.email],[text(lang,'手机号','Phone','Telepon'),record.phone],[text(lang,'提交时间','Submitted','Diajukan'),stamp(record.createdAt)],[text(lang,'报名对象','Applicant','Pendaftar'),record.forAnother?text(lang,'代他人报名','Another learner','Siswa lain'):text(lang,'本人报名','Self','Diri sendiri')],[text(lang,'关联商机','Opportunity','Peluang'),record.opportunityId?<a href={'/crm?tab=opportunities&opportunity='+record.opportunityId}>{record.opportunityId}</a>:'—'],[text(lang,'正式客户','CRM customer','Pelanggan CRM'),record.leadId?<a href={'/crm?tab=leads&lead='+record.leadId}>{record.businessNumber||record.leadId}</a>:text(lang,'尚未创建／关联','Not yet linked','Belum ditautkan')]].map(([key,value])=><div key={String(key)}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
    <h2>{text(lang,'报名进程','Enrollment progress','Proses pendaftaran')}</h2><ol className="intent-timeline">
     <li><strong>{text(lang,'报名资料已保存','Submission saved','Pengajuan disimpan')}</strong><time>{stamp(record.createdAt)}</time><p>{record.classTitle}</p></li>
     {record.mailHistory.map(m=><li key={m.challengeId}><strong>{word(lang,mailWords[m.state as keyof typeof mailWords]??mailWords.unknown)}</strong><time>{stamp(m.at)}</time></li>)}
     <li><strong>{record.verifiedAt?text(lang,'邮箱验证成功','Email verified','Email terverifikasi'):text(lang,'等待用户填写验证码','Waiting for code entry','Menunggu pengisian kode')}</strong><time>{stamp(record.verifiedAt)}</time></li>
     {record.verifiedAt&&<li><strong>{record.identityReadyAt?text(lang,'身份可正常处理','Identity ready','Identitas siap diproses'):text(lang,'身份待核对','Identity review pending','Menunggu tinjauan identitas')}</strong><time>{stamp(record.identityReadyAt)}</time></li>}
     {record.orderId&&<li><strong>{text(lang,'报名订单已创建','Order created','Pesanan dibuat')}</strong><time>{stamp(record.orderedAt)}</time><p>{record.orderId}</p></li>}
    </ol>
    <h2>{text(lang,'Meta 事件与排查','Meta events and diagnostics','Peristiwa Meta dan diagnosis')}</h2>
    <p className="intent-note">{text(lang,'事件接受不等于广告归因成功；客户 Lead 可能来自此前咨询，列出关联事件不代表本次重复产生。','Acceptance does not prove ad attribution. A linked Lead may originate from an earlier consultation; it is not a new duplicate.','Penerimaan bukan bukti atribusi iklan. Lead tertaut bisa berasal dari konsultasi sebelumnya, bukan duplikat baru.')}</p>
    {record.metaEvents.length?<AdminListTable label="Meta" headers={[text(lang,'事件','Event','Peristiwa'),text(lang,'状态／原因','Status / reason','Status / alasan'),text(lang,'发生时间','Occurred','Terjadi')]}>{record.metaEvents.map(e=><tr key={e.id}><td>{e.name}<small>{e.id}</small></td><td>{word(lang,eventWords[e.state]??[e.state])}{e.reason&&<small>{metaDiagnosticLabel(e.reason,lang)}</small>}</td><td>{stamp(e.occurredAt)}</td></tr>)}</AdminListTable>:<p>{text(lang,'暂无关联回传记录','No linked conversion events','Belum ada peristiwa konversi tertaut')}</p>}
    <AdminDisclosure heading={text(lang,'来源与记录编号','Source and record IDs','Sumber dan ID catatan')}><dl className="intent-fields">{[[text(lang,'来源','Source','Sumber'),record.source],[text(lang,'核实状态','Evidence status','Status bukti'),record.sourceStatus||'unknown'],['Intent ID',record.id],['Customer ID',record.customerId],...Object.entries(record.sourceParameters)].map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl></AdminDisclosure>
   </article></div>:<><AdminListState lang={lang} state="empty" message={text(lang,'记录不存在或不在当前账号权限范围内。','Record unavailable or outside your access scope.','Catatan tidak tersedia atau di luar akses Anda.')}/><button className="crm-work-button" onClick={()=>choose(null)}>{text(lang,'返回列表','Back to list','Kembali ke daftar')}</button></>)}
 </section>;
}
function intentDimension(r:EnrollmentIntentRecord,key:string){return ({sources:r.source,providers:r.provider,levels:r.level,formats:r.format,campaigns:r.sourceParameters.meta_campaign_id||r.sourceParameters.utm_campaign||'unknown',adsets:r.sourceParameters.meta_adset_id||'unknown',ads:r.sourceParameters.meta_ad_id||'unknown'} as Record<string,string>)[key];}
export function EnrollmentIntentJourney({data,lang,isLight}:{data:EnrollmentIntentAnalytics;lang:CrmLanguage;isLight:boolean}){
 const [dimension,setDimension]=useState<'sources'|'providers'|'levels'|'formats'|'campaigns'|'adsets'|'ads'>('sources'),s=data.summary;
 const detailParams=new URLSearchParams({tab:'leads',customerArea:'preverification',intentStage:'all'});for(const key of ['from','to','level','format'] as const)if(data[key])detailParams.set('intent'+key[0].toUpperCase()+key.slice(1),data[key]!);
 const detailHref='/crm?'+detailParams;
 const labels={sources:text(lang,'来源','Source','Sumber'),providers:text(lang,'邮箱服务商','Email provider','Penyedia email'),levels:text(lang,'HSK级别','HSK level','Tingkat HSK'),formats:text(lang,'班型','Class format','Jenis kelas'),campaigns:'Campaign',adsets:'AdSet',ads:'Ad'};
 const rate=(value:number|null)=>value===null?'—':new Intl.NumberFormat(lang==='zh'?'zh-CN':lang==='id'?'id-ID':'en',{style:'percent',maximumFractionDigits:1}).format(value);
 return <section className="intent-journey"><h2>{text(lang,'报名提交与邮箱验证','Enrollment submission and email verification','Pengajuan pendaftaran dan verifikasi email')}</h2>
  <p className="intent-note">{text(lang,'按当前日期、HSK级别和班型筛选的提交意向追踪后续结果；不与 GA 访问事件混算。仅显示当前账号有权查看的客户。','Tracks subsequent outcomes for intents submitted in the selected dates, level and format, within your customer access. Separate from GA traffic.','Melacak hasil minat yang diajukan sesuai tanggal, tingkat dan jenis kelas dalam akses Anda. Terpisah dari trafik GA.')}</p>
  <div className="intent-metrics">{[[text(lang,'已提交意向','Submitted intents','Minat diajukan'),s.submitted],[text(lang,'邮箱已验证','Email verified','Email terverifikasi'),s.verified],[text(lang,'身份可处理','Identity ready','Identitas siap'),s.identityReady],[text(lang,'已建单','Ordered','Dipesan'),s.ordered],[text(lang,'已足额付款意向','Fully paid intents','Minat dibayar penuh'),s.paid]].map(([key,value])=><div key={key}><span>{key}</span><strong>{value}</strong></div>)}</div>
  <p>{text(lang,'去重联系资料','Distinct contact details','Data kontak unik')} {s.customers} · {text(lang,'去重访客','Distinct visitors','Pengunjung unik')} {s.visitors} · {text(lang,'验证率','Verification rate','Rasio verifikasi')} {rate(s.verificationRate)} · {text(lang,'建单率','Order rate','Rasio pesanan')} {rate(s.orderRate)}</p>
  <p className="intent-note">{text(lang,'24小时观察已结束','24-hour observation ended','Observasi 24 jam berakhir')} {s.matureSubmitted} · {text(lang,'其中尚未验证','Still unverified','Masih belum diverifikasi')} {s.matureUnverified} · {text(lang,'仍在观察','Still observing','Masih diamati')} {s.submitted-s.matureSubmitted} · {text(lang,'验证耗时中位数（秒）','Median verification time (seconds)','Median waktu verifikasi (detik)')} {s.medianVerificationSeconds===null?'—':Math.round(s.medianVerificationSeconds)}</p>
  <p className="intent-note">{text(lang,'发送请求','Delivery attempts','Percobaan pengiriman')} {s.attempts} · {text(lang,'服务接受／模拟','Accepted / simulated','Diterima / simulasi')} {s.acceptedAttempts} · {text(lang,'当前发送失败客户','Contacts with rejected delivery','Kontak dengan pengiriman ditolak')} {s.failed} · {text(lang,'当前结果未知客户','Contacts with unknown delivery','Kontak dengan hasil tidak diketahui')} {s.unknown}</p>
  <AdminSingleSelect {...{lang,isLight}} label={text(lang,'分析维度','Group by','Kelompokkan')} value={dimension} options={Object.entries(labels).map(([value,label])=>({value,label}))} onChange={v=>setDimension(v as typeof dimension)}/>
  {data[dimension].length?<AdminListTable label={labels[dimension]} headers={[labels[dimension],text(lang,'提交','Submitted','Diajukan'),text(lang,'验证','Verified','Terverifikasi'),text(lang,'建单','Ordered','Dipesan'),text(lang,'足额','Fully paid','Dibayar penuh'),text(lang,'验证率','Verification rate','Rasio verifikasi')]}>{data[dimension].map(row=><tr key={row.label}><th scope="row"><a className="admin-record-entry" href={detailHref+'&intentDimension='+dimension+'&intentValue='+encodeURIComponent(row.label)}>{row.label||text(lang,'未记录','Unknown','Tidak tercatat')}</a></th><td>{row.submitted}</td><td>{row.verified}</td><td>{row.ordered}</td><td>{row.paid}</td><td>{rate(row.verificationRate)}</td></tr>)}</AdminListTable>:<AdminListState lang={lang} state="empty"/>}
  <a className="crm-work-button" href={detailHref}>{text(lang,'查看报名意向明细','View enrollment intents','Lihat rincian minat pendaftaran')}</a>
 </section>;
}
