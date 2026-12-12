import {useEffect,useRef,useState} from 'react';
import {AdminDialog} from '../../admin/AdminDialog';
import {AdminSingleSelect} from '../../admin/AdminSingleSelect';
import {monitorApi,monitorThreadUrl,reviewCategories,reviewVerdicts,type MonitorPoint} from '../../../utils/consultationMonitor';
import type {CrmLanguage} from '../../../utils/crmLanguage';
import {word,type Words} from './monitorText';

const labels:Record<string,Words>={
  pass:['合格','Pass','Lulus'],issue:['发现问题','Issue found','Ada masalah'],uncertain:['无法判断','Inconclusive','Belum pasti'],
  facts:['事实准确性','Factual accuracy','Ketepatan fakta'],answer:['有无漏答','Question coverage','Cakupan pertanyaan'],
  recommendation:['推荐时机','Timing of recommendation','Waktu rekomendasi'],next_step:['下一步能否兑现','Feasible next step','Langkah yang dapat dipenuhi'],
  handoff:['人工接手判断','Staff handoff','Pengalihan ke staf'],boundaries:['身份、联系等边界','Identity and contact boundaries','Batas identitas dan kontak'],
};

type Evidence={reply:string;question:string;review?:{verdict:string;categories:string[];note:string}};
export function MonitorReview({point,lang,light,onClose,onSave}:{point:MonitorPoint;lang:CrmLanguage;light:boolean;onClose:()=>void;onSave:()=>void}){
  const t=(...w:Words)=>word(lang,w), request=useRef<{body:string;id:string}|null>(null);
  const [evidence,setEvidence]=useState<Evidence>(),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [verdict,setVerdict]=useState(''),[categories,setCategories]=useState<string[]>([]),[note,setNote]=useState('');
  const url=monitorApi+'/review/'+point.channel+'/'+encodeURIComponent(point.thread)+'/'+encodeURIComponent(point.message??'');
  useEffect(()=>{
    const controller=new AbortController();
    fetch(url,{signal:controller.signal,cache:'no-store'}).then(async r=>{
      if(!r.ok)throw Error(String(r.status));
      setEvidence(await r.json());
    }).catch(error=>{if(!controller.signal.aborted)setError(String(error.message));});
    return ()=>controller.abort();
  },[url]);
  const save=async()=>{
    const values={verdict,categories,note}, body=JSON.stringify(values);
    if(request.current?.body!==body)request.current={body,id:crypto.randomUUID()};
    setBusy(true);setError('');
    try{
      const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...values,requestId:request.current.id})});
      if(!r.ok)throw Error(String(r.status));
      onSave();onClose();
    }catch(error){setError(error instanceof Error?error.message:'unknown');}
    finally{setBusy(false);}
  };
  return <AdminDialog light={light} busy={busy} onRequestClose={onClose} aria-labelledby="monitor-review-title" className="monitor-dialog">
    <h2 id="monitor-review-title" tabIndex={-1}>{t('抽查AI回复','Review AI answer','Tinjau balasan AI')}</h2>
    {error&&<p role="alert">{error==='409'?t('这条回复已有审核结果。关闭后刷新核对。','This reply already has a review. Close and refresh.','Balasan sudah ditinjau. Tutup dan segarkan.'):t('暂不能读取或保存。请先核对当前记录。','Could not read or save. Check the current record.','Tidak dapat membaca atau menyimpan. Periksa catatan saat ini.')}</p>}
    {!evidence&&!error&&<p role="status">{t('读取中…','Loading…','Memuat…')}</p>}
    {evidence&&<>
      <div className="monitor-review-evidence">
        <section><h3>{t('客户问题','Customer question','Pertanyaan pelanggan')}</h3><p>{evidence.question||t('缺少对应问题记录','No linked question is available','Pertanyaan terkait tidak tersedia')}</p></section>
        <section><h3>{t('AI回复','AI answer','Balasan AI')}</h3><p>{evidence.reply}</p></section>
      </div>
      <p><a href={monitorThreadUrl(point.channel,point.thread,lang)} target="_blank" rel="noreferrer">{t('打开原会话核对','Check original conversation','Periksa percakapan asli')}</a>
      {' · '}<a href={'/crm?tab=enrollment-management&lang='+lang} target="_blank" rel="noreferrer">{t('核对班次资料','Check class information','Periksa data kelas')}</a></p>
      {evidence.review?<p>{word(lang,labels[evidence.review.verdict])} · {evidence.review.categories.map(v=>word(lang,labels[v])).join(' / ')} {evidence.review.note}</p>:
        <form onSubmit={event=>{event.preventDefault();void save();}}>
          <AdminSingleSelect label={t('审核结论','Review result','Hasil tinjauan')} value={verdict}
            options={reviewVerdicts.map(v=>({value:v,label:word(lang,labels[v])}))} onChange={setVerdict} lang={lang} isLight={light}/>
          {verdict==='issue'&&<fieldset><legend>{t('发现了什么问题','What was wrong?','Apa masalahnya?')}</legend>
            {reviewCategories.map(v=><label key={v}><input type="checkbox" checked={categories.includes(v)} onChange={e=>setCategories(old=>e.target.checked?[...old,v]:old.filter(x=>x!==v))}/>{word(lang,labels[v])}</label>)}</fieldset>}
          <label className="monitor-review-note">{t('核对说明','Review note','Catatan tinjauan')}<textarea value={note} maxLength={1000} onChange={e=>setNote(e.target.value)}/></label>
          <button type="submit" className="monitor-button primary" disabled={busy||!verdict||verdict==='issue'&&!categories.length}>{t('保存审核','Save review','Simpan tinjauan')}</button>
        </form>}
    </>}
    <button type="button" className="monitor-button" onClick={onClose} disabled={busy}>{t('关闭','Close','Tutup')}</button>
  </AdminDialog>;
}
