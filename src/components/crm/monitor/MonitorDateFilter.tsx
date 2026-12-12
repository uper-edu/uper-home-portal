import {useState} from 'react';
import {AdminDateField} from '../../admin/AdminDateField';
import {AdminSingleSelect} from '../../admin/AdminSingleSelect';
import {monitorCalendarDay,monitorDatePresets,monitorDateRangeIssue,monitorMaxDateDays,monitorPresetRange,
  type MonitorDateRange} from '../../../utils/consultationMonitor';
import type {CrmLanguage} from '../../../utils/crmLanguage';
import {word,type Words} from './monitorText';

const presetLabels:Record<typeof monitorDatePresets[number],Words>={
  1:['今天','Today','Hari ini'],
  7:['最近7天','Last 7 days','7 hari terakhir'],
  14:['最近14天','Last 14 days','14 hari terakhir'],
  30:['最近30天','Last 30 days','30 hari terakhir'],
};

export function MonitorDateFilter({lang,isLight,range,custom,activeFilter,onApply}:{
  lang:CrmLanguage;isLight:boolean;range:MonitorDateRange;custom:boolean;activeFilter:boolean;
  onApply:(range:MonitorDateRange,custom:boolean)=>void;
}){
  const t=(...words:Words)=>word(lang,words);
  const [draft,setDraft]=useState<MonitorDateRange>();
  const now=Date.now(),today=monitorCalendarDay(now);
  const preset=monitorDatePresets.find(days=>{
    const option=monitorPresetRange(days,now);
    return option.from===range.from&&option.to===range.to;
  });
  const issue=draft&&monitorDateRangeIssue(draft,today);
  const issueLabel=issue==='future'?t('日期不能晚于今天。','Choose dates up to today.','Tanggal tidak boleh lewat hari ini.'):
    issue==='reversed'?t('结束日期不能早于开始日期。','Choose an end date on or after the start date.','Tanggal akhir harus sama dengan atau setelah tanggal mulai.'):
    issue==='too_long'?t(`最多选择${monitorMaxDateDays}天。`,`Choose up to ${monitorMaxDateDays} days.`,`Pilih maksimal ${monitorMaxDateDays} hari.`):
    t('请选择开始和结束日期。','Choose a start date and an end date.','Pilih tanggal awal dan akhir.');
  const applied=range.from===range.to?range.from:range.from+' – '+range.to;
  return <div className="monitor-date-filter">
    <AdminSingleSelect label={t('统计时间','Date range','Rentang tanggal')} lang={lang} isLight={isLight}
      activeFilter={activeFilter} value={draft||custom||!preset?'custom':String(preset)}
      options={[...monitorDatePresets.map(days=>({value:String(days),label:word(lang,presetLabels[days])})),
        {value:'custom',label:t('自定义日期','Custom dates','Tanggal khusus')}]}
      onChange={value=>{
        if(value==='custom'){setDraft(range);return;}
        const days=monitorDatePresets.find(days=>String(days)===value);
        if(days){setDraft(undefined);onApply(monitorPresetRange(days,Date.now()),false);}
      }}/>
    <small className="monitor-date-period" aria-live="polite">{applied} WIB</small>
    {draft&&<form className="monitor-date-custom" aria-label={t('自定义日期范围','Custom date range','Rentang tanggal khusus')}
      onSubmit={event=>{
        event.preventDefault();
        if(issue)return;
        setDraft(undefined);onApply(draft,true);
      }}>
      <AdminDateField label={t('开始日期','Start date','Tanggal mulai')} lang={lang} latest={today}
        value={draft.from} onChange={from=>setDraft({...draft,from})}/>
      <AdminDateField label={t('结束日期','End date','Tanggal akhir')} lang={lang} latest={today}
        value={draft.to} onChange={to=>setDraft({...draft,to})}/>
      <button type="submit" className="monitor-button primary" disabled={!!issue}>{t('应用','Apply','Terapkan')}</button>
      <button type="button" className="monitor-inline" onClick={()=>setDraft(undefined)}>{t('取消','Cancel','Batal')}</button>
      {issue&&<small className="admin-status" data-tone="danger" role="status">{issueLabel}</small>}
    </form>}
  </div>;
}
