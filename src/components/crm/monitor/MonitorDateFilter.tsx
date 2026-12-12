import {useRef} from 'react';
import {AdminCalendarPicker} from '../../admin/AdminCalendarPicker';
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
  const calendar=useRef<HTMLButtonElement>(null);
  const now=Date.now(),today=monitorCalendarDay(now);
  const preset=monitorDatePresets.find(days=>{
    const option=monitorPresetRange(days,now);
    return option.from===range.from&&option.to===range.to;
  });
  const validate=(from:string,to:string)=>{
    const issue=monitorDateRangeIssue({from,to},today);
    if(issue==='future')return t('日期不能晚于今天。','Choose dates up to today.','Tanggal tidak boleh lewat hari ini.');
    if(issue==='reversed')return t('结束日期不能早于开始日期。','Choose an end date on or after the start date.','Tanggal akhir harus sama dengan atau setelah tanggal mulai.');
    if(issue==='too_long')return t(`最多选择 ${monitorMaxDateDays} 天。`,`Choose up to ${monitorMaxDateDays} days.`,`Pilih maksimal ${monitorMaxDateDays} hari.`);
    if(issue)return t('请选择开始和结束日期。','Choose a start date and an end date.','Pilih tanggal awal dan akhir.');
  };
  const applied=range.from===range.to?range.from:range.from+' – '+range.to;
  return <div className="monitor-date-filter">
    <AdminSingleSelect label={t('统计时间','Date range','Rentang tanggal')} lang={lang} isLight={isLight}
      activeFilter={activeFilter} value={custom||!preset?'custom':String(preset)}
      options={[...monitorDatePresets.map(days=>({value:String(days),label:word(lang,presetLabels[days])})),
        {value:'custom',label:t('自定义日期','Custom dates','Tanggal khusus'),activateWhenSelected:true}]}
      onChange={value=>{
        if(value==='custom'){calendar.current?.click();return;}
        const days=monitorDatePresets.find(days=>String(days)===value);
        if(days)onApply(monitorPresetRange(days,Date.now()),false);
      }}/>
    <AdminCalendarPicker label={t('自定义日期范围','Custom date range','Rentang tanggal khusus')} lang={lang}
      value={[range.from,range.to]} placeholder={applied+' WIB'} anchorDate={today}
      isDateSelectable={day=>day<=today} onChange={([from,to])=>{if(!validate(from,to))onApply({from,to},true);}}
      range={{triggerRef:calendar,validate,hint:t(`WIB · 最多 ${monitorMaxDateDays} 天`,`WIB · Up to ${monitorMaxDateDays} days`,`WIB · Maks. ${monitorMaxDateDays} hari`)}}/>
  </div>;
}
