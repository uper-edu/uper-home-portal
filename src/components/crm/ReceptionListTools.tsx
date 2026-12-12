import {useId,useLayoutEffect,useRef,useState} from 'react';
import {Search,ArrowDownWideNarrow,Check,Clock3,Globe,SlidersHorizontal,X} from 'lucide-react';
import {AdminSearchField} from '../admin/AdminSearchField';
import {AdminSingleSelect} from '../admin/AdminSingleSelect';
import {SocialProfileIcon} from '../SocialProfileIcon';
import type {CrmLanguage} from '../../utils/crmLanguage';

import {useReceptionPopover} from './useReceptionPopover';

type Translate=(zh:string,en:string,id:string)=>string;
const scopes=(t:Translate)=>[{value:'all',label:t('全部','All','Semua')},{value:'pending',label:t('待接手','Waiting','Menunggu')},{value:'assistance',label:t('AI在岗 - 需人工支持','AI active - needs support','AI aktif - perlu bantuan staf')},{value:'mine',label:t('我处理中','Handling by me','Sedang saya tangani')},{value:'qualified',label:t('有效咨询','Valid enquiries','Konsultasi valid')},{value:'qualified_anonymous',label:t('匿名有效咨询','Anonymous valid enquiries','Konsultasi valid anonim')},{value:'qualified_linked',label:t('已关联客户的咨询','Enquiries linked to customers','Konsultasi pelanggan tertaut')},{value:'no_route',label:t('尚无站外联系方式','No offsite contact','Belum ada kontak luar situs')},{value:'requested_followup',label:t('按请求跟进','Follow up as requested','Tindak lanjut sesuai permintaan')},{value:'identity_pending',label:t('身份待核对','Identity review','Periksa identitas')}];
export const emptyFilters={filter:'all',channel:'',needLevel:'',needFormat:'',needPeriod:'',budgetUnit:'',needFrom:'',needTo:''};
type Filters=typeof emptyFilters;
export function initialReceptionFilters(query:string):Filters {
 const params=new URLSearchParams(query);
 const filter=params.get('conversationFilter')??'all';
 const channel=params.get('conversationChannel')??(params.get('thread')?.startsWith('web/')?'web':'whatsapp');
 return {...emptyFilters,
   filter:['urgent','mine_waiting','team_waiting'].includes(filter)?'pending':scopes(zh=>zh).some(option=>option.value===filter)?filter:'all',
   channel:channel==='web'||channel==='whatsapp'?channel:'',
   needLevel:params.get('consultationLevel')??'',needFormat:params.get('consultationFormat')??'',
   needFrom:params.get('consultationFrom')??'',needTo:params.get('consultationTo')??''};
}

type ListToolsProps={
 lang:CrmLanguage;isLight:boolean;mobile:boolean;total?:number;
 search:string;onSearch:(value:string)=>void;sort:string;onSort:(value:string)=>void;
 filters:Filters;onChange:(values:Filters)=>void;
};
type Tag={key:string;name:string;remove:()=>void};

function FilterTags({tags,showAll,clear,t}:{tags:Tag[];showAll:()=>void;clear:()=>void;t:Translate}){
 const row=useRef<HTMLDivElement>(null);
 const [visible,setVisible]=useState(tags.length);
 const names=tags.map(tag=>tag.name).join('|');
 // Measure complete labels, including the remove buttons. The summary stays on one line.
 useLayoutEffect(()=>{
   const el=row.current;if(!el)return;
   const fit=()=>{
     const widths=Array.from(el.querySelectorAll<HTMLElement>('[data-measure]'),child=>child.offsetWidth);
     const styles=getComputedStyle(el);
     const room=el.clientWidth-parseFloat(styles.paddingLeft)-parseFloat(styles.paddingRight)-el.querySelector<HTMLElement>('.reception-clear-tags')!.offsetWidth;
     const gap=parseFloat(getComputedStyle(el).columnGap);
     let used=0,n=0;
     for(const width of widths){
       used+=width+gap;
       if(used+(n===widths.length-1?0:30+gap)>room)break;
       n++;
     }
     setVisible(Math.max(1,n));
   };
   fit();const observer=new ResizeObserver(fit);observer.observe(el);
   return()=>observer.disconnect();
 },[names]);
 const rest=tags.slice(visible);
 return <div className="reception-filter-tags" ref={row} role="group" aria-label={t('已选条件','Applied filters','Filter aktif')}>
   <div className="reception-measures" aria-hidden="true">{tags.map(tag=><span className="reception-tag" data-measure key={tag.key}>{tag.name}<X size={12}/></span>)}</div>
   {tags.slice(0,visible).map(tag=><button type="button" className="reception-tag" key={tag.key} onClick={tag.remove} aria-label={t('移除','Remove ','Hapus ')+tag.name} title={tag.name}><span>{tag.name}</span><X size={12}/></button>)}
   {rest.length>0&&<button type="button" className="reception-tag reception-more-tags" aria-label={t('查看全部筛选条件','Show all filters','Tampilkan semua filter')} title={rest.map(tag=>tag.name).join(' · ')} onClick={showAll}>+{rest.length}</button>}
   <button className="reception-clear-tags" type="button" onClick={clear}>{t('清除','Clear','Hapus')}</button>
 </div>;
}

export function ReceptionListTools({lang,isLight,mobile,total,search,onSearch,sort,onSort,filters,onChange}:ListToolsProps){
 const t:Translate=(zh,en,id)=>lang==='zh'?zh:lang==='id'?id:en;
 const pop=useReceptionPopover(), searchRef=useRef<HTMLInputElement>(null);
 const [searching,setSearching]=useState(false),launcher=useRef<HTMLButtonElement>(null);
 const dismiss=()=>{setSearching(false);launcher.current?.focus()};
 const scopeId=useId(),queues=scopes(t);
 const bar=useRef<HTMLDivElement>(null);
 const fields=[
  {key:'channel',label:t('渠道','Channel','Kanal'),options:[{value:'whatsapp',label:'WhatsApp'},{value:'web',label:t('官网 Chat','Website Chat','Chat situs')}]},
  {label:t('级别','Level','Level'),key:'needLevel',options:['HSK 1','HSK 2','HSK 3','HSK 4'].map(value=>({value,label:value}))},{label:t('班型','Class format','Jenis kelas'),key:'needFormat',options:[{value:'standard',label:t('标准班','Standard','Reguler')},{value:'small',label:t('小班','Small class','Kelas kecil')},{value:'one-on-one',label:t('一对一','One-to-one','Privat')}]},{label:t('时段','Availability','Jadwal'),key:'needPeriod',options:[{value:'weekend',label:t('周末','Weekend','Akhir pekan')},{value:'weekday',label:t('工作日','Weekdays','Hari kerja')},{value:'evening',label:t('晚上','Evening','Malam')}]},{label:t('预算单位','Budget unit','Satuan anggaran'),key:'budgetUnit',options:[{value:'course',label:t('全课程','Whole course','Seluruh kursus')},{value:'month',label:t('每月','Per month','Per bulan')},{value:'lesson',label:t('每课','Per lesson','Per pertemuan')}]}
 ] as const;
 const scope=queues.find(option=>option.value===filters.filter);
 const active:Tag[]=[];
 function remove(next:Filters){
   onChange(next);pop.trigger.current?.focus({preventScroll:true});
 }
 if(scope&&!['all','mine','pending','assistance'].includes(filters.filter))active.push({key:'filter',name:scope.label,remove:()=>remove({...filters,filter:'all'})});
 for(const {key,options} of fields){
   if(filters[key])active.push({key,name:options.find(o=>o.value===filters[key])?.label??filters[key],remove:()=>remove({...filters,[key]:''})});
 }
 const range=filters.needFrom||filters.needTo?[filters.needFrom||'…',filters.needTo||'…'].join(' – ')+' WIB':'';
 const resetRange=()=>onChange({...filters,needFrom:'',needTo:''});
 if(range)active.push({key:'date',name:range,remove:()=>{resetRange();pop.trigger.current?.focus({preventScroll:true})}});
 const title=t('筛选会话','Filter conversations','Filter percakapan');
 const count=total===undefined?'—':String(total);
 const result=t('匹配 '+count+' 组',count+' groups',count+' grup');
 const sortOptions=[
   {value:'priority',label:t('处理优先','Priority','Prioritas'),description:t('待接手、待回复的排在前面','Pending takeovers and replies first','Dahulukan yang perlu ditangani atau dibalas')},
   {value:'recent',label:t('最近消息','Latest message','Pesan terbaru'),description:t('最近有消息的排在前面','Most recent messages first','Urutkan dari pesan terbaru')}
 ];
 const clear=t('清除筛选','Clear filters','Hapus filter');
 const clearSearch=()=>{onSearch('');searchRef.current?.focus({preventScroll:true})};
 const clearAll=()=>{onChange(emptyFilters);searchRef.current?.focus({preventScroll:true})};
 const activeLabel=active.length?t('已选 '+active.length+' 项',active.length+' filters',active.length+' filter')+' · '+active.map(tag=>tag.name).join('、'):t('筛选会话 · 处理范围、渠道和课程需求','Filter by queue, channel and course needs','Filter antrean, kanal, dan kebutuhan kursus');
 return <div className="reception-list-tools">
   <div className="reception-list-search" ref={bar}>
     {mobile&&<button ref={launcher} type="button" className="reception-icon-tool" data-active={!!search||undefined} aria-label={t('搜索客户或消息','Search conversations','Cari percakapan')} title={search} onClick={()=>{setSearching(true);requestAnimationFrame(()=>searchRef.current?.focus())}}><Search size={18}/></button>}
     <div hidden={mobile&&!searching} onKeyDown={e=>{if(mobile&&e.key==='Escape')dismiss()}} className="reception-search-wrap" data-filled={!!search||undefined} style={{'--count-digits':count.length} as React.CSSProperties}>
       {mobile&&<button type="button" onClick={dismiss} aria-label={t('关闭搜索','Close search','Tutup pencarian')}><X size={18}/></button>}
       <AdminSearchField inputRef={searchRef} label={t('搜索客户和消息','Search customers and messages','Cari pelanggan dan pesan')} placeholder={t('搜客户或消息','Search','Cari')} value={search} onChange={onSearch}/>
       <div className="reception-search-end">
         {!!search&&<button type="button" aria-label={t('清除搜索','Clear search','Hapus pencarian')} onClick={clearSearch}><X size={14}/></button>}
         <span className="reception-list-count" role="status" aria-live="polite" aria-label={result} title={t('同一位已确认客户只计一组。','Confirmed customers count once across channels.','Pelanggan terkonfirmasi dihitung sekali lintas kanal.')}>{count}</span>
       </div>
     </div>
     <button type="button" ref={pop.trigger} className="reception-icon-tool" aria-label={title+(active.length?' · '+active.length:'')} aria-haspopup="dialog" popoverTarget={pop.id} aria-expanded={pop.open} data-hint={activeLabel} data-active={!!active.length||mobile&&sort!=='priority'||undefined}>
       <SlidersHorizontal size={18}/>{!!active.length&&<span aria-hidden="true">{active.length}</span>}
     </button>
     <div className="reception-float reception-filter-panel" id={pop.id} ref={pop.panel} popover="auto" role="dialog" aria-labelledby={pop.id+'-title'} onToggle={pop.onToggle} data-admin-select-host="">
       <header><h3 id={pop.id+'-title'}>{title}</h3><output>{result}</output>
        <button type="button" disabled={!active.length&&filters.filter==='all'&&(!mobile||sort==='priority')} onClick={()=>{onChange(emptyFilters);if(mobile)onSort("priority");document.getElementById(scopeId)?.focus({preventScroll:true})}}>{clear}</button>
        <button type="button" data-initial-focus onClick={pop.close} aria-label={t('关闭筛选','Close filters','Tutup filter')}><X size={16}/></button>
       </header>
       <div className="reception-filter-body">
         {mobile&&<div className="reception-filter-row"><span>{t('排序','Sort','Urutan')}</span>
           <AdminSingleSelect label={t('排序','Sort','Urutan')} value={sort} options={sortOptions} onChange={onSort} lang={lang} isLight={isLight} activeFilter={sort!=='priority'}/>
         </div>}
         <div className="reception-filter-row"><span>{t('处理范围','Queue','Antrean')}</span>
           <AdminSingleSelect controlId={scopeId} label={t('处理范围','Queue','Antrean')} value={filters.filter} onChange={filter=>onChange({...filters,filter})} options={queues} lang={lang} isLight={isLight} activeFilter={filters.filter!=='all'}/>
         </div>
         {range&&<button type="button" className="reception-tag" onClick={resetRange} aria-label={t('清除日期范围','Clear dates','Hapus tanggal')}><span>{range}</span><X size={12}/></button>}
         {fields.map(({key,label,options})=><div key={key}>
          {key==='needLevel'&&<div className="reception-filter-caption"><strong>{t('课程需求','Course needs','Kebutuhan kursus')}</strong><span>{t('点选即生效，再点取消','Select to apply, select again to clear','Pilih untuk menerapkan, pilih lagi untuk membatalkan')}</span></div>}
          <div className="reception-filter-row"><span>{label}</span>
           <div className="reception-options" role="group" aria-label={label} onKeyDown={event=>{
             const buttons=Array.from(event.currentTarget.querySelectorAll('button')),i=buttons.indexOf(event.target as HTMLButtonElement);
             const next=({ArrowRight:i+1,ArrowLeft:i-1,Home:0,End:buttons.length-1} as Record<string,number>)[event.key];
             if(next!==undefined){event.preventDefault();buttons[(next+buttons.length)%buttons.length].focus()}
           }}>
            {options.map(({value,label})=>{
              const checked=filters[key]===value;
              return <button key={value} type="button" aria-pressed={checked} onClick={()=>onChange({...filters,[key]:checked?'':value})}>
                {key==='channel'&&(value==='web'?<Globe size={15}/>:<SocialProfileIcon platform="whatsapp"/>)}{label}{checked&&<Check size={12} aria-hidden="true"/>}
              </button>
            })}
           </div>
          </div>
         </div>)}
       </div>
     </div>
     {!mobile&&<AdminSingleSelect className="reception-sort" beside={bar} label={t('排序','Sort','Urutan')} triggerIcon={sort==='recent'?Clock3:ArrowDownWideNarrow} activeFilter={sort==='recent'} value={sort} options={sortOptions} onChange={onSort} lang={lang} isLight={isLight}/>}

   </div>
   {!mobile&&!!active.length&&<FilterTags tags={active} clear={clearAll} showAll={()=>{if(!pop.open)pop.trigger.current?.click();pop.trigger.current?.focus({preventScroll:true})}} t={t}/>}
 </div>;
}
