import {useEffect,useRef,useState} from 'react';
import {AdminPageHeader} from '../admin/AdminPageHeader';
import {AdminSearchField} from '../admin/AdminSearchField';
import {AdminSingleSelect} from '../admin/AdminSingleSelect';
import {AdminStatus} from '../AdminStatus';
import {AdminDisclosure} from '../admin/AdminDisclosure';
import {formatCrmEventTime} from '../../utils/crmOperatingTime';
import {customerWindow,type WhatsAppConversation,type WhatsAppMessage} from '../../utils/whatsapp';
import type {CrmLanguage} from '../../utils/crmLanguage';
import './whatsapp-workspace.css';
import {whatsappNotice} from '../../utils/whatsappNotices';
const base='/api/crm/whatsapp/conversations';
async function request(url:string,body?:unknown){
  const r=await fetch(url,{cache:'no-store',method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(20000)});
  const data=await r.json();if(!r.ok)throw Object.assign(Error(data.error),{status:r.status});return data;
}
export function CrmWhatsAppInbox({lang,isLight,actorId,onDraftChange=()=>{}}:{lang:CrmLanguage;isLight:boolean;actorId:string;onDraftChange?:(v:boolean)=>void}){
  const t=(en:string,id:string,zh:string)=>lang==='zh'?zh:lang==='id'?id:en;
  const [list,setList]=useState<any>(),[detail,setDetail]=useState<any>(),[search,setSearch]=useState(''),[control,setControl]=useState('active'),[source,setSource]=useState(''),[ownerFilter,setOwnerFilter]=useState('');
  const [selected,setSelected]=useState(()=>new URLSearchParams(location.search).get('conversation')??'');
  const [drafts,setDrafts]=useState<Record<string,string>>({}),[note,setNote]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [owner,setOwner]=useState(''),[templateKey,setTemplateKey]=useState(''),[templateParams,setTemplateParams]=useState<string[]>([]),[permissionEvidence,setPermissionEvidence]=useState('');
  const [older,setOlder]=useState<WhatsAppMessage[]>([]),[olderDone,setOlderDone]=useState(false);
  const [page,setPage]=useState(0),[loading,setLoading]=useState(true),[uncertain,setUncertain]=useState<any>(null);
  const serial=useRef(0),detailSerial=useRef(0),selectedRef=useRef(selected),draftsRef=useRef(drafts);
  selectedRef.current=selected;draftsRef.current=drafts;
  const draft=drafts[selected]??'';
  useEffect(()=>{onDraftChange(Object.values(drafts).some(v=>!!v.trim()));return()=>onDraftChange(false);},[drafts,onDraftChange]);
  useEffect(()=>{
    const protect=(e:BeforeUnloadEvent)=>{if(Object.values(draftsRef.current).some(v=>!!v.trim()))e.preventDefault();};
    window.addEventListener('beforeunload',protect);return()=>window.removeEventListener('beforeunload',protect);
  },[]);
  async function load(){
    const id=++serial.current;
    try{const data=await request(base+'?'+new URLSearchParams({search,control,source,owner:ownerFilter,page:String(page),lead:new URLSearchParams(location.search).get('lead')??''}));if(id!==serial.current)return;setList(data);setError('');}
    catch(e){if(id===serial.current){if((e as any).status===403|| (e as any).status===401){setList(undefined);setDetail(undefined);}setError((e as Error).message);}}
    finally{if(id===serial.current)setLoading(false);}
  }
  async function loadDetail(id:string){
    const seq=++detailSerial.current;
    try{
      const data=await request(base+'/'+encodeURIComponent(id));
      if(seq!==detailSerial.current||selectedRef.current!==id)return;
      setDetail(data);
      const lastInbound=[...data.messages].reverse().find((m:WhatsAppMessage)=>m.direction==='in');
      if(lastInbound&&document.visibilityState==='visible')void request(base+'/'+id+'/read',{messageId:lastInbound.id}).catch(()=>{});
    }catch(e){if(seq===detailSerial.current){setDetail(undefined);setError((e as Error).message);}}
  }
  useEffect(()=>{void load();const timer=setInterval(()=>void load(),5000);return()=>{clearInterval(timer);serial.current++;};},[search,control,source,ownerFilter,page]);
  useEffect(()=>{setDetail(undefined);setOlder([]);setOlderDone(false);setTemplateKey('');setTemplateParams([]);if(!selected)return;void loadDetail(selected);const timer=setInterval(()=>void loadDetail(selected),5000);return()=>{clearInterval(timer);detailSerial.current++;};},[selected]);
  const labels:Record<string,string>={ai:t('AI responding','AI menjawab','AI 接待'),waiting:t('Needs a person','Perlu staf','等待人工'),human:t('Human handling','Ditangani staf','人工接待'),closed:t('Closed','Ditutup','本次已结束')};
  const states:Record<string,string>={received:t('Received','Diterima','已接收'),pending:t('Queued','Dalam antrean','待发送'),sending:t('Sending','Mengirim','正在发送'),
    accepted:t('Accepted by Meta','Diterima Meta','Meta 已接受'),sent:t('Sent','Terkirim','已发送'),delivered:t('Delivered','Sampai','已送达'),read:t('Read','Dibaca','已读'),
    failed:t('Failed','Gagal','发送失败'),unknown:t('Result unknown — check first','Hasil belum diketahui — periksa dulu','结果未知，先核对'),cancelled:t('Cancelled','Dibatalkan','已取消'),simulated:t('Simulated only','Hanya simulasi','仅模拟')};
  const choose=(id:string)=>{setSelected(id);const url=new URL(location.href);url.searchParams.set('conversation',id);history.replaceState({},'',url);};
  const c:WhatsAppConversation|undefined=detail?.conversation;
  async function mutate(kind:'actions'|'messages',extra:object){
    if(!c||busy||uncertain)return;
    const target=c.id,body={requestId:crypto.randomUUID(),revision:c.revision,...extra};
    setBusy(true);setError('');
    try{
      await request(base+'/'+target+'/'+kind,body);
      if(kind==='messages'&&!(extra as any).template)setDrafts(old=>({...old,[target]:''}));
      await Promise.all([load(),loadDetail(target)]);
    }catch(e){
      const status=(e as any).status;
      if(!status||status>=500)setUncertain({conversationId:target,requestId:body.requestId,kind});
      setError((e as Error).message);if(status===409)await loadDetail(target);
    }finally{setBusy(false);}
  }
  async function reconcile(){
    if(!uncertain)return;setBusy(true);
    try{
      await request(base+'/'+uncertain.conversationId+'/operations/'+uncertain.requestId);
      if(uncertain.kind==='messages')setDrafts(old=>({...old,[uncertain.conversationId]:''}));
      setUncertain(null);setError('');await loadDetail(selected);
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  const selectedTemplate=detail?.templates?.find((item:any)=>item.name+'|'+item.language===templateKey);
  const templateBody=selectedTemplate?.data?.components?.find((item:any)=>item.type==='BODY')?.text??'';
  const parametersNeeded=Math.max(0,...[...templateBody.matchAll(/\{\{(\d+)\}\}/g)].map(match=>Number(match[1])));
  const templateReady=!!selectedTemplate&&c?.profile?.whatsappFollowupAllowed===true&&Array.from({length:parametersNeeded},(_,i)=>templateParams[i]?.trim()).every(Boolean);
  const templatePreview=templateBody.replace(/\{\{(\d+)\}\}/g,(_all:string,n:string)=>templateParams[Number(n)-1]??'…');
  async function loadOlder(){
    if(!c||busy)return;setBusy(true);
    try{const first=older[0]??detail.messages[0];if(!first)return;const data=await request(base+'/'+c.id+'?before='+encodeURIComponent(first.id));setOlder(current=>[...data.messages,...current]);setOlderDone(!data.hasOlder);}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <section className="wa-workspace" data-theme={isLight?'light':'dark'}>
    <AdminPageHeader title={t('WhatsApp conversations','Percakapan WhatsApp','WhatsApp 会话')} subtitle={t('Shared inbox · AI advice · Human takeover','Kotak masuk bersama · Konsultasi AI · Pengambilalihan staf','共享收件箱 · AI 课程咨询 · 人工接管')}
      actions={<button type="button" className="crm-work-button" onClick={()=>void load()}>{t('Refresh','Segarkan','刷新')}</button>}/>
    {error&&<p role="alert" className="wa-error">{t('Could not complete the operation.','Operasi belum dapat diselesaikan.','操作未完成。')} {whatsappNotice(error,lang)}</p>}
    {uncertain&&<p role="status">{t('The response was lost. Keep your draft and check the original request; do not send again.','Respons terputus. Simpan draf dan periksa permintaan asli; jangan kirim ulang.','响应丢失，草稿已保留。请核对原请求，不要重复发送。')} <button type="button" className="crm-work-button" disabled={busy} onClick={()=>void reconcile()}>{t('Check result','Periksa hasil','核对结果')}</button></p>}
    {list&&<dl className="wa-metrics">{[
      [t('Contacts','Kontak','联系人数'),list.metrics.contacts],[t('Waiting for a person','Menunggu staf','等待人工'),list.metrics.waiting],
      [t('AI handling','Ditangani AI','AI 接待'),list.metrics.ai],[t('Qualified contacts','Kontak valid','有效线索'),list.metrics.qualified],
      [t('Orders','Pesanan','关联订单'),list.metrics.orders],[t('Proof review','Pemeriksaan bukti','凭证待核'),list.metrics.proofReview],[t('Currently fully paid','Saat ini lunas','当前已付清'),list.metrics.fullyPaid],[t('Failed / unknown','Gagal / belum diketahui','失败／未知'),list.metrics.failures+' / '+list.metrics.unknown],
    ].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    {list&&<p className="crm-work-muted">{t('Current filter cohort; payment work counts active orders. Simulation, system notices and enrollment updates do not count as first replies.','Kelompok sesuai filter; pekerjaan pembayaran hanya pesanan aktif. Simulasi, pemberitahuan sistem, dan pembaruan pendaftaran bukan balasan awal.','按当前筛选会话统计；付款待办只计进行中订单。模拟、系统提示及报名通知不计首响。')} {t('AI tokens','Token AI','AI Token')}：{list.metrics.aiTokens} · {t('Billable messages','Pesan ditagih','计费消息')}：{list.metrics.billableMessages} · {t('Mean first reply (seconds)','Rata-rata balasan awal (detik)','平均首响（秒）')}：{list.metrics.firstReplySeconds??'—'} · P95：{list.metrics.firstReplyP95Seconds??'—'} · {t('No first reply','Belum ada balasan awal','尚无首响')}：{list.metrics.unansweredConversations??0}</p>}
    <div className="wa-columns">
      <aside className="wa-thread-list" aria-label={t('Conversations','Percakapan','会话列表')}>
        <AdminSearchField label={t('Find a conversation','Cari percakapan','搜索会话')} value={search} onChange={v=>{setSearch(v);setPage(0);}}/>
        <AdminSingleSelect label={t('Handling status','Status penanganan','接待状态')} value={control} options={[{value:'active',label:t('Active conversations','Percakapan aktif','当前会话')},{value:'',label:t('All','Semua','全部')},...Object.entries(labels).map(([value,label])=>({value,label}))]} onChange={v=>{setControl(v);setPage(0);}} lang={lang} isLight={isLight}/>
        <AdminSingleSelect label={t('Ownership','Penanggung jawab','会话归属')} value={ownerFilter} options={[{value:'',label:t('All accessible','Semua yang diizinkan','有权查看的全部')},{value:'me',label:t('Handled by me','Ditangani saya','我接管的')},{value:'unassigned',label:t('Unassigned','Belum ditugaskan','尚未接管')}]} onChange={v=>{setOwnerFilter(v);setPage(0);}} lang={lang} isLight={isLight}/>
        <AdminSingleSelect label={t('Source','Sumber','来源')} value={source} options={[{value:'',label:t('All sources','Semua sumber','全部来源')},{value:'meta',label:'Meta'},{value:'google',label:'Google'},{value:'tiktok',label:'TikTok'},{value:'direct',label:t('Direct','Langsung','直接来信')},{value:'unknown',label:t('Unknown','Belum diketahui','未知')}]} onChange={v=>{setSource(v);setPage(0);}} lang={lang} isLight={isLight}/>
        {loading?<p role="status">{t('Loading…','Memuat…','正在读取…')}</p>:list&&!list.total?<p>{t('No conversations yet.','Belum ada percakapan.','暂无会话。')}</p>:null}
        {list?.items.map((row:WhatsAppConversation)=><button type="button" key={row.id} className="wa-thread" aria-current={selected===row.id?'true':undefined} onClick={()=>choose(row.id)}>
          <span className="wa-thread-heading"><strong>{row.contact_name}{Number(row.unread)>0?' · '+row.unread:''}</strong><span>{labels[row.control]}</span></span>
          <span className="wa-preview">{row.last_body||'—'}</span><time>{formatCrmEventTime(row.last_inbound_at)}</time>
        </button>)}
        {!!list?.total&&<div className="wa-pages"><button type="button" className="crm-work-button" disabled={!page} onClick={()=>setPage(page-1)}>{t('Previous','Sebelumnya','上一页')}</button><span>{page+1} / {Math.ceil(list.total/50)}</span><button type="button" className="crm-work-button" disabled={(page+1)*50>=list.total} onClick={()=>setPage(page+1)}>{t('Next','Berikutnya','下一页')}</button></div>}
      </aside>
      <main className="wa-thread-main" aria-label={t('Conversation','Percakapan','对话')}>
        {!c?<p role="status">{selected?t('Loading conversation…','Memuat percakapan…','正在读取对话…'):t('Choose a conversation.','Pilih percakapan.','选择一段会话。')}</p>:<>
          <header className="wa-conversation-heading"><strong>{c.contact_name}</strong><AdminStatus tone={c.control==='waiting'?'warning':'neutral'}>{labels[c.control]}</AdminStatus>
            <div className="wa-actions">
              {detail.canReply&&c.control!=='human'&&<button type="button" className="crm-work-button" disabled={busy||!!uncertain} onClick={()=>void mutate('actions',{action:'claim'})}>{t('Take over','Ambil alih','接管')}</button>}
              {c.owner_id===actorId&&<><button type="button" className="crm-work-button" disabled={busy||!!uncertain} onClick={()=>void mutate('actions',{action:'resume_ai'})}>{t('Return to AI','Kembalikan ke AI','交还 AI')}</button><button type="button" className="crm-work-button" disabled={busy||!!uncertain} onClick={()=>void mutate('actions',{action:'close'})}>{t('Close','Tutup','结束本次处理')}</button></>}
            </div>
          </header>
          {detail.canAssign&&<div className="wa-transfer">
            <AdminSingleSelect label={t('Transfer conversation','Alihkan percakapan','转交会话')} value={owner} options={[{value:'',label:t('Choose an employee','Pilih staf','选择员工')},...detail.owners.map((person:any)=>({value:person.id,label:person.name}))]} onChange={setOwner} lang={lang} isLight={isLight}/>
            <button type="button" className="crm-work-button" disabled={!owner||busy||!!uncertain} onClick={()=>void mutate('actions',{action:'assign',ownerId:owner})}>{t('Transfer','Alihkan','转交')}</button>
          </div>}
          <div className="wa-messages" role="log" aria-label={t('Messages','Pesan','消息')}>
            {!olderDone&&detail.hasOlder&&<button type="button" className="crm-work-button" disabled={busy} onClick={()=>void loadOlder()}>{t('Load earlier messages','Muat pesan sebelumnya','查看更早消息')}</button>}
            {[...new Map<string,WhatsAppMessage>([...older,...detail.messages].map((m:WhatsAppMessage)=>[m.id,m])).values()].map((message:WhatsAppMessage)=><article key={message.id} className="wa-message" data-direction={message.direction}>
              <header><strong>{message.direction==='in'?c.contact_name:message.direction==='note'?t('Internal note','Catatan internal','内部备注'):message.actor==='ai'?'UPER AI':message.actor==='service'?t('Service notice','Pemberitahuan layanan','服务提示'):String(message.data?.employeeName??message.actor)}</strong><time>{formatCrmEventTime(message.created_at)}</time></header>
              <p>{message.body||t('Attachment','Lampiran','附件')}</p>
              {!!message.data?.media&&<a href={base+'/'+c.id+'/media/'+message.id} target="_blank" rel="noopener noreferrer">{t('Open attachment','Buka lampiran','查看附件')}</a>}
              {message.direction==='out'&&<small>{states[message.state]}{message.data?.reason?' · '+whatsappNotice(String(message.data.reason),lang):''}</small>}
            </article>)}
          </div>
          {detail.canReply&&<form className="wa-composer" onSubmit={e=>{e.preventDefault();void mutate('messages',{text:!note&&selectedTemplate?templatePreview:draft,kind:note?'note':'text',...(!note&&selectedTemplate?{template:{name:selectedTemplate.name,language:selectedTemplate.language,parameters:Array.from({length:parametersNeeded},(_,i)=>templateParams[i])}}:{})});}}>
            <label><input type="checkbox" checked={note} onChange={e=>setNote(e.target.checked)}/>{t('Internal note — not sent to the customer','Catatan internal — tidak dikirim ke pelanggan','内部备注，不发送给客户')}</label>
            {!note&&!customerWindow(c.last_inbound_at)&&<p role="status">{t('The service window has closed. Free-text replies are unavailable; use an approved template with follow-up permission.','Jendela layanan berakhir. Balasan bebas tidak tersedia; gunakan templat yang disetujui dengan izin tindak lanjut.','客服窗口已结束。自由回复不可发送；跟进需获准模板及联系许可。')}</p>}
            {!note&&<AdminSingleSelect label={t('Reply format','Format balasan','回复方式')} value={templateKey} options={[{value:'',label:t('Free text','Teks bebas','自由回复')},...detail.templates.map((item:any)=>({value:item.name+'|'+item.language,label:item.name+' · '+item.language}))]} onChange={v=>{setTemplateKey(v);setTemplateParams([]);}} lang={lang} isLight={isLight}/>}
            {!note&&selectedTemplate&&<><p>{t('Approved template preview','Pratinjau templat disetujui','获批模板预览')}：{templatePreview}</p>
              {Array.from({length:parametersNeeded},(_,index)=><label key={index}>{t('Parameter','Parameter','参数')} {index+1}<input className="admin-text-input" value={templateParams[index]??''} maxLength={500} onChange={e=>setTemplateParams(old=>{const values=[...old];values[index]=e.target.value;return values;})}/></label>)}
              {c.profile?.whatsappFollowupAllowed!==true&&<p>{t('Customer follow-up permission has not been recorded.','Izin tindak lanjut pelanggan belum dicatat.','尚未记录客户后续联系许可。')}</p>}
            </>}
            {(note||!selectedTemplate)&&<textarea aria-label={note?t('Internal note','Catatan internal','内部备注'):t('Reply','Balasan','回复')} value={draft} maxLength={4000} disabled={busy} onChange={e=>setDrafts(old=>({...old,[selected]:e.target.value}))}/>}
            <button type="submit" className="crm-work-button" data-primary="true" disabled={busy||!!uncertain||!(note?draft.trim():selectedTemplate?templateReady:draft.trim()&&customerWindow(c.last_inbound_at))||!note&&(c.control!=='human'||c.owner_id!==actorId)}>{busy?t('Saving…','Menyimpan…','正在保存…'):note?t('Save note','Simpan catatan','保存备注'):t('Send','Kirim','发送')}</button>
          </form>}
        </>}
      </main>
      {c&&<aside className="wa-customer-context" aria-label={t('Customer context','Konteks pelanggan','客户资料')}>
        <h2>{t('Customer','Pelanggan','客户')}</h2><a href={'/crm?tab=leads&lead='+encodeURIComponent(c.lead_id)}>{c.contact_name}</a>
        <p>{t('Qualification','Kualifikasi','线索状态')}：{c.profile?.whatsappQualification==='qualified'?t('Qualified','Valid','有效咨询'):t('Details pending','Menunggu informasi','待完善咨询资料')}</p>
        <p>{t('Email','Email','邮箱')}：{c.profile?.email??'—'}</p><p>{t('Phone','Telepon','电话')}：{c.profile?.whatsapp??'—'}</p>
        {detail.canReply&&c.owner_id===actorId&&<div>
          <AdminSingleSelect label={t('Customer permission evidence','Bukti izin pelanggan','客户联系许可依据')} value={permissionEvidence} options={[{value:'',label:t('Select a customer message','Pilih pesan pelanggan','选择客户原话')},...detail.messages.filter((m:WhatsAppMessage)=>m.direction==='in').map((m:WhatsAppMessage)=>({value:m.id,label:m.body.slice(0,90)||m.kind}))]} onChange={setPermissionEvidence} lang={lang} isLight={isLight}/>
          <p>{t('Record only an explicit customer permission or withdrawal.','Catat hanya izin atau pencabutan yang jelas dari pelanggan.','仅根据客户明确的许可或撤回记录，不以广告点击代替。')}</p>
          <button type="button" className="crm-work-button" disabled={!permissionEvidence||busy||!!uncertain} onClick={()=>void mutate('actions',{action:'followup_permission',allowed:true,evidenceId:permissionEvidence})}>{t('Record permission','Catat izin','记录许可')}</button>
          <button type="button" className="crm-work-button" disabled={!permissionEvidence||busy||!!uncertain} onClick={()=>void mutate('actions',{action:'followup_permission',allowed:false,evidenceId:permissionEvidence})}>{t('Record withdrawal','Catat pencabutan','记录撤回')}</button>
        </div>}
        <h2>{t('Source evidence','Bukti sumber','来源证据')}</h2>
        {(['first','last'] as const).map(key=>{const touch=c.source?.[key] as any;return <p key={key}>{key==='first'?t('First touch','Sumber pertama','首次来源'):t('Latest touch','Sumber terbaru','最近来源')}：{touch?.parameters?.utm_source??(touch?.source_type?'Meta':touch?.kind==='direct'?t('Direct','Langsung','直接来信'):'—')} · {touch?.reportStatus==='verified'?t('Verified against reports','Terverifikasi laporan','已与报表核实'):touch?.reportStatus==='conflict'?t('Conflicting evidence','Bukti bertentangan','证据冲突'):t('Reported / not verified','Dilaporkan / belum diverifikasi','来源声明，尚未核实')}</p>;})}
        <AdminDisclosure heading={t('View original source evidence','Lihat bukti sumber asli','查看原始来源证据')} density="compact"><pre>{JSON.stringify(c.source,null,2)}</pre></AdminDisclosure>
        <h2>{t('Enrollments','Pendaftaran','关联报名')}</h2>
        {detail.links.length?detail.links.map((link:any)=><p key={link.kind+link.record_id}><a href={'/crm?tab=enrollment-management&classId='+encodeURIComponent(link.class_id)+(link.kind==='order'?'&rosterOrder='+encodeURIComponent(link.record_id):'')}>{link.kind==='order'?t('Order','Pesanan','订单'):t('Waitlist','Daftar tunggu','候补')} · {link.record_id.slice(0,8)}</a></p>):<p>{t('No linked registrations yet.','Belum ada pendaftaran terkait.','暂无关联报名。')}</p>}
      </aside>}
    </div>
  </section>;
}
