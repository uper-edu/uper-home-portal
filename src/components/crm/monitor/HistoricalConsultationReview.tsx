import {useRef,useState} from 'react';
import {ArrowUpRight} from 'lucide-react';
import {AdminOperationLayer} from '../../admin/AdminOperationLayer';
import {AdminSingleSelect} from '../../admin/AdminSingleSelect';
import {monitorApi,monitorThreadUrl} from '../../../utils/consultationMonitor';
import {formatCrmEventTime} from '../../../utils/crmOperatingTime';
import {historicalQualifications,historicalReviewLimit,type HistoricalDraft,type HistoricalQualification} from '../../../utils/historicalConsultation';
import {conversionThreadKey,type ConversionThread} from '../../../utils/consultationConversion';
import type {CrmLanguage} from '../../../utils/crmLanguage';
import {word,type Words} from './monitorText';

const decisions:Record<HistoricalQualification,Words>={
  qualified:['有效咨询','Qualified enquiry','Konsultasi valid'],
  uncertain:['待确认咨询需求','Need pending confirmation','Kebutuhan menunggu konfirmasi'],
  not_qualified:['未发现明确需求','No clear need identified','Tidak ditemukan kebutuhan jelas'],
};
const fields:Record<string,Words>={
  level:['HSK 级别','HSK level','Level HSK'],format:['班型','Class format','Format kelas'],
  schedule:['时间偏好','Schedule preference','Preferensi jadwal'],budget:['预算','Budget','Anggaran'],
  start:['开始时间','Start time','Waktu mulai'],goal:['学习目标','Learning goal','Tujuan belajar'],
  concern:['顾虑','Concerns','Kekhawatiran'],
};
type Entry={draft?:HistoricalDraft;value?:HistoricalQualification;state:'drafting'|'ready'|'saving'|'saved'|'error';error?:string};
const key=(row:ConversionThread)=>conversionThreadKey(row.channel,row.id);
const conflict=(error:string|undefined)=>error==='historical_assessment_changed'||error==='historical_draft_invalid';
async function request(row:ConversionThread,action:'draft'|'confirm',body?:object){
  const response=await fetch(monitorApi+'/historical-assessment/'+key(row)+'/'+action,{
    method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body??{}),signal:AbortSignal.timeout(110_000),
  });
  const result=await response.json();
  if(!response.ok)throw Error(result.error??'historical_request_failed');
  return result;
}

export function HistoricalConsultationReview({rows,lang,isLight,label,onClose,onSaved,sourceLabel}:{
  rows:ConversionThread[];lang:CrmLanguage;isLight:boolean;label:(row:ConversionThread)=>string;
  sourceLabel:(row:ConversionThread)=>string;onClose:()=>void;onSaved:()=>void;
}){
  const t=(...v:Words)=>word(lang,v);
  const [selected,setSelected]=useState<string[]>(()=>rows.length===1?[key(rows[0])]:[]);
  const [entries,setEntries]=useState<Record<string,Entry>>({});
  const [page,setPage]=useState(0);
  const [working,setWorking]=useState(false);
  const guard=useRef(false);
  const size=8;
  const update=(id:string,next:Entry)=>setEntries(current=>({...current,[id]:next}));
  const analyze=async()=>{
    if(guard.current)return;
    guard.current=true;
    setWorking(true);
    const chosen=rows.filter(row=>selected.includes(key(row))&&!['ready','saved'].includes(entries[key(row)]?.state));
    for(const row of chosen){
      const id=key(row);
      update(id,{state:'drafting'});
      try{
        const draft:HistoricalDraft=await request(row,'draft');
        update(id,{state:'ready',draft,value:draft.qualification});
      }catch(error){update(id,{state:'error',error:(error as Error).message});}
    }
    setWorking(false);
    guard.current=false;
  };
  const save=async(row:ConversionThread,item:Entry)=>{
    if(guard.current||!item.draft||!item.value)return;
    guard.current=true;
    setWorking(true);
    const id=key(row);
    update(id,{...item,state:'saving'});
    try{
      await request(row,'confirm',{token:item.draft.token,qualification:item.value});
      update(id,{state:'saved'});
      setSelected(current=>current.filter(value=>value!==id));
      onSaved();
    }catch(error){update(id,{...item,state:'error',error:(error as Error).message});}
    finally{guard.current=false;setWorking(false);}
  };
  const readyToAnalyze=selected.some(id=>!['ready','saved'].includes(entries[id]?.state));
  const labelTitle=t('历史咨询补判','Historical enquiry review','Penilaian konsultasi historis');
  return <AdminOperationLayer title={labelTitle} lang={lang} isLight={isLight} busy={working} onClose={onClose}>
    <p className="monitor-muted">{t(
      'AI 最多分析每段会话最近 48 条消息。点击客户原话核对后，逐条确认保存。结果归入原来信日期，不计新增线索。',
      'AI reviews up to the last 48 messages per conversation. Open the quoted messages to check each draft before saving it individually. Results use the original enquiry date and do not count as new leads.',
      'AI meninjau hingga 48 pesan terakhir per percakapan. Buka kutipan untuk memeriksa setiap draf sebelum menyimpannya satu per satu. Hasil mengikuti tanggal konsultasi awal dan tidak dihitung sebagai prospek baru.')}</p>
    <div className="conversion-scatter-tools">
      <strong>{t(`已选 ${selected.length}/${historicalReviewLimit} 段`,`${selected.length}/${historicalReviewLimit} selected`,`${selected.length}/${historicalReviewLimit} dipilih`)}</strong>
      <button className="monitor-button" type="button" disabled={working||!readyToAnalyze} onClick={()=>void analyze()}>
        {t('分析所选会话','Analyse selected conversations','Analisis percakapan terpilih')}
      </button>
    </div>
    <ul className="conversion-record-list">
      {rows.slice(page*size,(page+1)*size).map(row=>{
        const id=key(row),item=entries[id],draft=item?.draft,checked=selected.includes(id);
        const selectable=item?.state!=='saved'&&(checked||selected.length<historicalReviewLimit);
        const evidenceLink=(messageId:string,quote:string)=>
          <a className="monitor-inline" href={monitorThreadUrl(row.channel,row.id,lang,{kind:'message',id:messageId})}
            target="_blank" rel="noopener">{quote}<ArrowUpRight size={13}/></a>;
        return <li key={id}>
          <div className="conversion-evidence">
            <label className="conversion-heading">
              <input type="checkbox" checked={checked} disabled={working||!selectable} onChange={event=>{
                setSelected(current=>event.target.checked?[...current,id]:current.filter(value=>value!==id));
              }}/>
              <b>{row.displayIdentity?.name??row.displayIdentity?.contact??label(row)}</b>
              <span className="monitor-muted">{formatCrmEventTime(new Date(row.first).toISOString())} · {sourceLabel(row)}</span>
            </label>
            {item?.state==='drafting'&&<p role="status">{t('正在分析…','Analysing…','Sedang menganalisis…')}</p>}
            {item?.state==='saved'&&<p role="status">{t('历史判断已保存。','Historical assessment saved.','Penilaian historis tersimpan.')}</p>}
            {item?.state==='error'&&<p role="alert" className="monitor-notice" data-tone={conflict(item.error)?'warning':'danger'}>
              {conflict(item.error)?t('会话、来源或判断已更新，或草稿已过期。请重新核对后再分析。','The conversation, source or assessment changed, or the draft expired. Review the conversation and analyse again.','Percakapan, sumber atau penilaian berubah, atau draf kedaluwarsa. Periksa percakapan dan analisis kembali.'):
                item.error==='historical_evidence_unavailable'?t('未找到可核对的客户文字，请查看原会话。','No customer text to verify. Check the conversation.','Tidak ada teks pelanggan untuk diperiksa. Buka percakapan.'):
                draft?t('保存结果暂未确认。可核对后用原草稿重试。','The save could not be confirmed. Check and retry with the same draft.','Penyimpanan belum terkonfirmasi. Periksa dan coba lagi dengan draf yang sama.'):
                t('暂时无法生成有原话依据的草稿。可重新分析。','A draft with original evidence could not be generated. Try again.','Draf dengan bukti asli belum dapat dibuat. Coba lagi.')}
              {(conflict(item.error)||item.error==='historical_evidence_unavailable')&&<> <a className="monitor-inline" href={monitorThreadUrl(row.channel,row.id,lang)} target="_blank" rel="noopener">{t('重新核对会话','Review conversation','Periksa percakapan')}</a></>}
            </p>}
            {draft&&item.state!=='saved'&&<>
              <strong>{t('AI 草稿 · 待人工确认','AI draft · awaiting confirmation','Draf AI · menunggu konfirmasi')}</strong>
              <p>{draft.summary}</p>
              <ul className="conversion-record-list">
                {draft.evidence.map(({messageId,quote,at},index)=><li key={index}>
                  {evidenceLink(messageId,quote)} <small>{formatCrmEventTime(at)}</small>
                </li>)}
              </ul>
              {!!draft.facts.length&&<dl>{draft.facts.map((fact,index)=><div className="historical-fact" key={index}>
                <dt>{word(lang,fields[fact.field])}</dt><dd>{evidenceLink(fact.evidence.messageId,fact.evidence.quote)}</dd>
              </div>)}</dl>}
              {!conflict(item.error)&&<div className="conversion-scatter-tools">
                <AdminSingleSelect label={t('确认结论','Confirm assessment','Konfirmasi penilaian')} lang={lang} isLight={isLight}
                  disabled={working} options={historicalQualifications.map(value=>({value,label:word(lang,decisions[value])}))}
                  value={item.value??draft.qualification} onChange={value=>update(id,{...item,value:value as HistoricalQualification})}/>
                <button className="monitor-button" type="button" disabled={working} onClick={()=>void save(row,item)}>
                  {item.state==='saving'?t('正在保存…','Saving…','Menyimpan…'):t('确认并保存这段','Confirm and save this conversation','Konfirmasi dan simpan percakapan ini')}
                </button>
              </div>}
            </>}
          </div>
        </li>;
      })}
    </ul>
    {rows.length>size&&<div className="conversion-pages">
      <button type="button" className="monitor-button" disabled={!page} onClick={()=>setPage(page-1)}>{t('上一页','Previous','Sebelumnya')}</button>
      <span>{page+1} / {Math.ceil(rows.length/size)}</span>
      <button type="button" className="monitor-button" disabled={(page+1)*size>=rows.length} onClick={()=>setPage(page+1)}>{t('下一页','Next','Berikutnya')}</button>
    </div>}
  </AdminOperationLayer>;
}
