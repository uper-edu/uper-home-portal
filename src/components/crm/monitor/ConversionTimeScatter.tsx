import {useEffect,useId,useLayoutEffect,useRef,useState,type KeyboardEvent,type PointerEvent,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {ArrowUpRight,Maximize2,Scan} from 'lucide-react';
import {AdminSingleSelect} from '../../admin/AdminSingleSelect';
import {AdminField} from '../../AdminForm';
import {AdminMetricHelp} from '../../admin/AdminMetricHelp';
import {boundConversionRange,conversionConversationThreads,conversionCustomTimeRange,conversionDayMs,conversionLevels,conversionPointDiameter,
  conversionPointTime,conversionPresetTimeRange,conversionRiskPriority,conversionWibTimeInput,
  conversionStages,type ConversionScatterPoint,type ConversionLevelGroup,
  type ConversionRisk,type ConversionStage,type ConversionThread,type ConversionTimeAxis,type ConversionTimePreset,type ConversionTimeRange,type ConversionView} from '../../../utils/consultationConversion';
import {monitorCalendarDay,monitorThreadUrl} from '../../../utils/consultationMonitor';
import type {CrmLanguage} from '../../../utils/crmLanguage';
import {ConversionOrderMoney} from './ConversionOrderMoney';
import {word,type Words} from './monitorText';
import './monitor-time-scatter.css';

const channels={web:['官网Chat','Website Chat','Chat situs'],whatsapp:['WhatsApp','WhatsApp','WhatsApp'],
  both:['跨渠道','Cross-channel','Lintas kanal']} satisfies Record<ConversionScatterPoint['shape'],Words>;
const hour=3_600_000;
const wib=7*hour;
const allLevels=[...conversionLevels,'multiple','unknown'] as const;

export function matchesConversionLevel(point:ConversionScatterPoint,level:string){
  return level==='all'||point.levelGroup===level||point.levels.some(value=>value===level);
}

export const levelName=(lang:CrmLanguage,level:ConversionLevelGroup)=>level==='multiple'?
  word(lang,['多个级别','Multiple levels','Beberapa tingkat']):level==='unknown'?
  word(lang,['未明确级别','Level unspecified','Tingkat belum jelas']):level;

type Axis='x'|'y';
type DragAxis=Axis|'both';
type Viewport=Record<Axis,ConversionTimeRange>;
type SavedTimeRange={key:string}&({view:Viewport}|{preset:ConversionTimePreset});
type TimeDraft={axis:Axis;from:string;to:string};
type Position={x:number;y:number};
type Drag={id:number;axis:DragAxis;kind:'select'|'pan';start:Position;view:Viewport};
const span=(range:ConversionTimeRange)=>range[1]-range[0];
const sameRange=(a:ConversionTimeRange,b:ConversionTimeRange)=>a[0]===b[0]&&a[1]===b[1];
const includes=(range:ConversionTimeRange,value:number)=>range[0]<=value&&value<=range[1];

function timeTicks(start:number,end:number,maxTicks:number){
  const minute=60_000;
  const step=[5*minute,15*minute,30*minute,hour,2*hour,4*hour,6*hour,12*hour,conversionDayMs,
    2*conversionDayMs,3*conversionDayMs,5*conversionDayMs,7*conversionDayMs,14*conversionDayMs]
    .find(value=>(end-start)/value<=maxTicks)??Math.ceil((end-start)/(maxTicks*conversionDayMs))*conversionDayMs;
  const first=Math.ceil((start+wib)/step)*step-wib;
  return Array.from({length:Math.max(0,Math.floor((end-first)/step)+1)},(_,i)=>first+i*step);
}

function Dot({shape='web',size=13,risk='normal',stage,level,outlineOnly=false,pulse=false}:{
  shape?:ConversionScatterPoint['shape'];size?:number;risk?:ConversionRisk;stage?:ConversionStage;level?:ConversionLevelGroup;outlineOnly?:boolean;pulse?:boolean;
}){
  const paid=stage==='paid';
  const hollow=paid?undefined:stage==='anonymous'?'identity':stage==='missing_v3'?'unassessed':stage==='unqualified'?'pending':
    level==='unknown'||(!level&&stage==='unknown')?'unknown':undefined;
  const outline=risk==='urgent'||risk==='support';
  const mark=paid?<>
    <path className="conversion-medal-ribbons" d="M7.3 10.6 3.7 22l4.1-1.8 2.4 2.8 2.2-7.2ZM16.7 10.6 20.3 22l-4.1-1.8-2.4 2.8-2.2-7.2Z"/>
    <circle cx="12" cy="9" r="7.9"/>
    {size>=11&&<path className="conversion-medal-check" d="m8.7 9.1 2.1 2.1 4.5-4.5"/>}
  </>:shape==='web'?<circle cx="12" cy="12" r="10.3"/>:shape==='whatsapp'?
    <path d="M12 1.8 22.5 20.1 1.5 20.1Z" strokeLinejoin="round"/>:<path d="M12 1.5 22.5 12 12 22.5 1.5 12Z" strokeLinejoin="round"/>;
  const border=paid?<circle cx="12" cy="9" r="9.1"/>:mark;
  return <svg className="conversion-time-dot" width={size} height={size} viewBox="0 0 24 24" data-shape={paid?'medal':shape}
    data-risk={risk} data-point-stage={stage} data-point-level={level} data-hollow={hollow} data-outline-only={outlineOnly||undefined} aria-hidden="true">
    {pulse&&<g className="conversion-time-dot-pulse">{border}</g>}
    <g className="conversion-time-dot-core" transform={outline&&(hollow||paid)?'translate(2.6 2.6) scale(.78)':undefined}>{mark}</g>
    {outline&&<g className="conversion-time-dot-outline">{border}</g>}
  </svg>;
}

export function ConversionChartPreview({id,anchor,isLight,title,status,children,links,hint,hold,leave}:{
  id:string;anchor:HTMLButtonElement;isLight:boolean;title:string;status?:string;children:ReactNode;
  links?:ReactNode;hint?:string;hold:()=>void;leave:()=>void;
}){
  const card=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const panel=card.current!;
    const place=()=>{
      const box=anchor.getBoundingClientRect();
      const gap=9,edge=8;
      const right=box.right+gap+panel.offsetWidth<=window.innerWidth-edge;
      const left=right?box.right+gap:box.left-panel.offsetWidth-gap;
      panel.dataset.side=right?'right':'left';
      panel.style.left=Math.max(edge,Math.min(left,window.innerWidth-panel.offsetWidth-edge))+'px';
      panel.style.top=Math.max(edge,Math.min(box.top,window.innerHeight-panel.offsetHeight-edge))+'px';
    };
    place();
    window.addEventListener('scroll',place,true);
    window.addEventListener('resize',place);
    return ()=>{
      window.removeEventListener('scroll',place,true);
      window.removeEventListener('resize',place);
    };
  },[anchor,title,status]);
  return createPortal(<div ref={card} id={id} role={links?'group':'tooltip'} aria-label={title}
    className="conversion-point-preview" data-theme={isLight?'light':'dark'}
    onPointerEnter={hold} onPointerLeave={()=>{if(!card.current?.contains(document.activeElement))leave();}}
    onFocus={hold} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget)&&event.relatedTarget!==anchor)leave();}}
    onKeyDown={event=>{
      if(event.key==='Tab'&&event.shiftKey&&event.target===event.currentTarget.querySelector('a')){
        event.preventDefault();anchor.focus({preventScroll:true});
      }
    }}>
    <header><strong>{title}</strong>{status&&<small>{status}</small>}</header>
    <dl>{children}</dl>{(links||hint)&&<footer>{links??<span className="conversion-chart-preview-hint">{hint}</span>}</footer>}
  </div>,document.body);
}

type Props={
  points:ConversionScatterPoint[]; axis:ConversionTimeAxis; mode:'stage'|'level'; level:string; now:number; days:string[]; view:ConversionView;
  lang:CrmLanguage; isLight:boolean; demo:boolean; onNavigate:(row:ConversionThread)=>void; stageLabel:(stage:ConversionStage)=>string; riskLabel:(risk:ConversionRisk)=>string;
  change:(values:Record<string,string>)=>void; onSelect:(title:string,points:ConversionScatterPoint[])=>void;
};

export function ConversionTimeScatter({points,axis,mode,level,now,days,lang,isLight,demo,onNavigate,stageLabel,view:conversionView,riskLabel,change,onSelect}:Props){
  const t=(...text:Words)=>word(lang,text);
  const [saved,setSaved]=useState<SavedTimeRange>();
  const [draft,setDraft]=useState<TimeDraft>();
  const [rangeSubmitted,setRangeSubmitted]=useState(false);
  const rangeErrorId=useId();
  const rangeControlId=useId();
  const [selecting,setSelecting]=useState(false);
  const [legendOpen,setLegendOpen]=useState(false);
  const [preview,setPreview]=useState<{id:string;anchor:HTMLButtonElement}>();
  const previewId=useId();
  const closePreviewTimer=useRef<number|undefined>(undefined);
  const [selection,setSelection]=useState<{axis:DragAxis;start:Position;end:Position}>();
  const drag=useRef<Drag|undefined>(undefined);
  const [size,setSize]=useState({width:880,height:270});
  const graph=useRef<HTMLDivElement>(null);
  const [hasViewedPlot,setHasViewedPlot]=useState(false);
  useEffect(()=>{
    if(!graph.current)return;
    const observer=new ResizeObserver(([entry])=>setSize({width:entry.contentRect.width,height:entry.contentRect.height}));
    observer.observe(graph.current);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    if(hasViewedPlot||!graph.current)return;
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.intersectionRatio<.6)return;
      setHasViewedPlot(true);
      observer.disconnect();
    },{threshold:.6});
    observer.observe(graph.current);
    return ()=>observer.disconnect();
  },[hasViewedPlot]);
  const holdPreview=()=>window.clearTimeout(closePreviewTimer.current);
  useEffect(()=>()=>window.clearTimeout(closePreviewTimer.current),[]);
  useEffect(()=>{
    if(!preview)return;
    const onKey=(event:globalThis.KeyboardEvent)=>{
      if(event.key!=='Escape')return;
      if(document.getElementById(previewId)?.contains(document.activeElement))preview.anchor.focus({preventScroll:true});
      setPreview(undefined);
    };
    const onScroll=()=>{
      const card=document.getElementById(previewId);
      if(document.activeElement!==preview.anchor&&!card?.contains(document.activeElement))setPreview(undefined);
    };
    window.addEventListener('scroll',onScroll,{capture:true,passive:true});
    window.addEventListener('keydown',onKey);
    return ()=>{
      window.removeEventListener('scroll',onScroll,true);
      window.removeEventListener('keydown',onKey);
    };
  },[preview,previewId]);
  const axisLabel=axis==='inbound'?t('最近客户来信','Latest customer message','Pesan pelanggan terakhir'):
    t('最近有效沟通','Latest confirmed communication','Komunikasi terkonfirmasi terakhir');
  const firstLabel=t('首次来信','First customer message','Pesan pelanggan pertama');
  const chosen=points.filter(point=>matchesConversionLevel(point,level));
  const xStart=points.reduce((earliest,point)=>Math.min(earliest,Math.floor((point.first+wib)/conversionDayMs)*conversionDayMs-wib),
    Date.parse(days[0]+'T00:00:00+07:00')||now-conversionDayMs);
  const xEnd=Math.max(xStart+hour,Math.min(now,(Date.parse(days.at(-1)+'T00:00:00+07:00')||now)+conversionDayMs));
  const full:Viewport={x:[xStart,xEnd],y:[xStart,Math.max(now,xStart+hour)]};
  const viewportKey=days.join('/');
  const stored=saved?.key===viewportKey?saved:undefined;
  const preset=stored&&'preset' in stored?stored.preset:undefined;
  const view:Viewport=stored&&'view' in stored?{x:boundConversionRange(stored.view.x,full.x,1),
    y:boundConversionRange(stored.view.y,full.y,1)}:preset?{x:full.x,y:conversionPresetTimeRange(preset,now,full.y)}:full;
  const draftLimit=(target:Axis):ConversionTimeRange=>[full[target][0],Math.min(full[target][1],now)];
  const draftResult=draft&&conversionCustomTimeRange(draft.from,draft.to,draftLimit(draft.axis));
  const rangeIssue=rangeSubmitted&&draftResult&&'issue' in draftResult?draftResult.issue:undefined;
  const rangeError=rangeIssue&&({
    incomplete:t('请输入完整的开始和结束时间。','Enter a complete start and end date and time.','Masukkan tanggal dan waktu mulai serta akhir yang lengkap.'),
    reversed:t('结束时间必须晚于开始时间。','The end must be after the start.','Waktu akhir harus setelah waktu mulai.'),
    outside:t('请选择图表可用时间内的范围。','Choose a time range within the chart’s available dates.','Pilih rentang waktu dalam tanggal yang tersedia pada grafik.'),
    too_short:t('时间范围至少为 15 分钟。','Choose a range of at least 15 minutes.','Pilih rentang minimal 15 menit.'),
  }[rangeIssue]);
  const panning={x:!sameRange(view.x,full.x),y:!sameRange(view.y,full.y)};
  const zoomed=panning.x||panning.y;
  const inPlot=(point:ConversionScatterPoint,timeAxis:ConversionTimeAxis)=>
    includes(view.x,point.first)&&includes(view.y,conversionPointTime(point,timeAxis).at);
  const shown=chosen.filter(point=>inPlot(point,axis));
  const axisCount=(timeAxis:ConversionTimeAxis)=>chosen.filter(point=>inPlot(point,timeAxis)).length;
  const visiblePoints=points.filter(point=>inPlot(point,axis));
  const pulseIds=new Set(shown.filter(point=>point.risk==='urgent')
    .sort((a,b)=>conversionPointTime(b,axis).at-conversionPointTime(a,axis).at)
    .slice(0,3).map(point=>point.id));
  const previewPoint=preview&&!selecting?shown.find(point=>point.id===preview.id):undefined;
  const previewTime=previewPoint?conversionPointTime(previewPoint,axis):undefined;
  const previewIdentity=previewPoint?.displayIdentity;
  const previewName=previewIdentity?.name??previewIdentity?.contact;
  const previewThreads=previewPoint?conversionConversationThreads(previewPoint.threads):[];
  const showPreview=(id:string,anchor:HTMLButtonElement)=>{holdPreview();if(!selecting)setPreview({id,anchor});};
  const hidePreview=(id:string)=>{
    holdPreview();
    closePreviewTimer.current=window.setTimeout(()=>setPreview(current=>current?.id===id?undefined:current),160);
  };
  const xPadding=Math.min(22,size.width/4),yPadding=Math.min(14,size.height/4);
  const drawingWidth=Math.max(1,size.width-2*xPadding),drawingHeight=Math.max(1,size.height-2*yPadding);
  const x=(time:number)=>xPadding+drawingWidth*(time-view.x[0])/span(view.x);
  const y=(time:number)=>yPadding+drawingHeight*(view.y[1]-time)/span(view.y);
  const xTicks=timeTicks(...view.x,size.width<550?4:7),yTicks=timeTicks(...view.y,5);
  const diagonalFrom=Math.max(view.x[0],view.y[0]),diagonalTo=Math.min(view.x[1],view.y[1]);
  const clearSelection=()=>{setPreview(undefined);setSelecting(false);setSelection(undefined);drag.current=undefined;};
  const saveView=(next:Viewport)=>{setPreview(undefined);setDraft(undefined);setSaved({key:viewportKey,view:next});};
  const reset=()=>{clearSelection();setDraft(undefined);setSaved(undefined);document.getElementById(rangeControlId)?.focus({preventScroll:true});};
  const closeRangeDraft=()=>{setDraft(undefined);document.getElementById(rangeControlId)?.focus({preventScroll:true});};
  const editRange=(target:Axis)=>{
    const [left,right]=draftLimit(target),current=view[target];
    setDraft({axis:target,from:conversionWibTimeInput(Math.max(left,current[0])),to:conversionWibTimeInput(Math.min(right,current[1]))});
    setRangeSubmitted(false);
  };
  const changeRange=(value:string)=>{
    if(value==='full'){reset();return;}
    clearSelection();
    if(value==='custom'){editRange(draft?.axis??'y');return;}
    if(value==='today'||value==='six_hours'||value==='day'){
      setDraft(undefined);
      setSaved({key:viewportKey,preset:value});
    }
  };
  const position=(event:PointerEvent<HTMLDivElement>):Position=>{
    const plane=graph.current!;
    const box=plane.getBoundingClientRect();
    return {x:event.clientX-box.left-plane.clientLeft,y:event.clientY-box.top-plane.clientTop};
  };
  const startDrag=(direction:DragAxis,event:PointerEvent<HTMLDivElement>)=>{
    if(!event.isPrimary||event.button!==0||drag.current)return;
    const kind=direction==='both'?selecting?'select':zoomed?'pan':null:selecting||!panning[direction]?'select':'pan';
    if(!kind||direction==='both'&&kind==='pan'&&(event.target as Element).closest('button'))return;
    if(kind==='select')event.preventDefault();
    setPreview(undefined);
    event.currentTarget.setPointerCapture(event.pointerId);
    const start=position(event);
    drag.current={id:event.pointerId,axis:direction,kind,start,view};
    if(kind==='select')setSelection({axis:direction,start,end:start});
  };
  const shift=(range:ConversionTimeRange,change:number,limit:ConversionTimeRange)=>
    boundConversionRange([range[0]+change,range[1]+change],limit);
  const moveDrag=(event:PointerEvent<HTMLDivElement>)=>{
    const current=drag.current;
    if(!current||event.pointerId!==current.id)return;
    const end=position(event);
    if(current.kind==='select'){setSelection({axis:current.axis,start:current.start,end});return;}
    const deltaX=(current.start.x-end.x)*span(current.view.x)/drawingWidth;
    const deltaY=(end.y-current.start.y)*span(current.view.y)/drawingHeight;
    saveView({x:current.axis==='y'?current.view.x:shift(current.view.x,deltaX,full.x),
      y:current.axis==='x'?current.view.y:shift(current.view.y,deltaY,full.y)});
  };
  const endDrag=(event:PointerEvent<HTMLDivElement>)=>{
    const current=drag.current;
    if(!current||event.pointerId!==current.id)return;
    drag.current=undefined;
    setSelection(undefined);
    if(current.kind!=='select')return;
    const end=position(event);
    const tooNarrow=current.axis!=='y'&&Math.abs(current.start.x-end.x)<10;
    const tooShort=current.axis!=='x'&&Math.abs(current.start.y-end.y)<10;
    if(tooNarrow||tooShort)return;
    const at=(axis:Axis,point:Position)=>{
      const ratio=axis==='x'?(point.x-xPadding)/drawingWidth:1-(point.y-yPadding)/drawingHeight;
      return current.view[axis][0]+Math.max(0,Math.min(1,ratio))*span(current.view[axis]);
    };
    const selected=(axis:Axis)=>{
      const first=at(axis,current.start),last=at(axis,end);
      return boundConversionRange([Math.min(first,last),Math.max(first,last)],full[axis]);
    };
    saveView({x:current.axis==='y'?current.view.x:selected('x'),y:current.axis==='x'?current.view.y:selected('y')});
    setSelecting(false);
  };
  const cancelDrag=(event:PointerEvent<HTMLDivElement>)=>{
    if(event.pointerId!==drag.current?.id)return;
    drag.current=undefined;
    setSelection(undefined);
  };
  const dragEvents={onPointerMove:moveDrag,onPointerUp:endDrag,onPointerCancel:cancelDrag,onLostPointerCapture:cancelDrag};
  const panKeys=(axis:Axis,event:KeyboardEvent<HTMLDivElement>)=>{
    const range=view[axis],width=span(range);
    const earlier=event.key===(axis==='x'?'ArrowLeft':'ArrowDown');
    const later=event.key===(axis==='x'?'ArrowRight':'ArrowUp');
    let next:ConversionTimeRange;
    if(earlier||later)next=shift(range,(earlier?-1:1)*width*.15,full[axis]);
    else if(event.key==='+'||event.key==='='||event.key==='-'){
      const inset=width*(event.key==='-'?-.2:.2);
      next=boundConversionRange([range[0]+inset,range[1]-inset],full[axis]);
    }else if(event.key==='Home')next=full[axis];
    else return;
    event.preventDefault();
    saveView({...view,[axis]:next});
  };
  const axisTitle=(axis:Axis)=>panning[axis]?
    t('拖动平移，方向键也可操作','Drag to pan. Arrow keys also work.','Seret untuk menggeser. Tombol panah juga berfungsi.'):
    t('拖选时间范围，键盘可用 + 或 −','Drag to select a range, or use + and −','Seret untuk memilih rentang, atau gunakan + dan −');
  const selectionBox=selection&&{
    left:selection.axis==='y'?0:Math.min(selection.start.x,selection.end.x),
    top:selection.axis==='x'?0:Math.min(selection.start.y,selection.end.y),
    width:selection.axis==='y'?size.width:Math.abs(selection.start.x-selection.end.x),
    height:selection.axis==='x'?size.height:Math.abs(selection.start.y-selection.end.y),
  };
  const locale=lang==='zh'?'zh-CN':lang==='id'?'id-ID':'en-GB';
  const localDate=new Intl.DateTimeFormat(locale,{timeZone:'Asia/Jakarta',month:'numeric',day:'numeric'});
  const localHour=new Intl.DateTimeFormat(locale,{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const exact=new Intl.DateTimeFormat(locale,{timeZone:'Asia/Jakarta',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const tickText=(time:number,range:ConversionTimeRange)=>{
    if(monitorCalendarDay(range[0])===monitorCalendarDay(range[1]))return localHour.format(time);
    return span(range)<=2*conversionDayMs?localDate.format(time)+' '+localHour.format(time):localDate.format(time);
  };
  const rangeText=(range:ConversionTimeRange)=>exact.format(range[0])+' – '+exact.format(range[1])+' WIB';
  const activeLevels=allLevels.filter(id=>id===level||points.some(point=>point.levelGroup===id||point.levels.some(n=>n===id)));
  const riskOrder=(a:ConversionScatterPoint,b:ConversionScatterPoint)=>conversionRiskPriority[b.risk]-conversionRiskPriority[a.risk]
    ||conversionPointTime(b,axis).at-conversionPointTime(a,axis).at;
  const leadsShown=shown.filter(point=>point.isLead).length;
  const withoutLeads=shown.length-leadsShown;
  return <div className="conversion-time-scatter" data-axis={axis} data-color={mode}
    onKeyDown={event=>{if(event.key==='Escape'&&!event.defaultPrevented){
      if(selecting)clearSelection();else if(draft)closeRangeDraft();
    }}}>
    <div className="conversion-scatter-tools conversion-time-tools">
      <AdminSingleSelect label={t('纵轴时间','Vertical axis','Sumbu vertikal')} lang={lang} isLight={isLight} value={axis} activeFilter={axis!=='inbound'}
        options={[{value:'inbound',label:t('最近客户来信','Latest customer message','Pesan pelanggan terakhir'),count:axisCount('inbound')},
          {value:'conversation',label:t('最近有效沟通','Latest confirmed communication','Komunikasi terkonfirmasi terakhir'),count:axisCount('conversation')}]}
        onChange={value=>change({conversionTimeAxis:value==='inbound'?'':value,conversionRecord:''})}/>
      <AdminSingleSelect label={t('点的填充颜色','Point fill','Warna titik')} lang={lang} isLight={isLight} value={mode} activeFilter={mode!=='stage'}
        options={[{value:'stage',label:t('按转化阶段着色','Color by conversion stage','Warna menurut tahap'),count:shown.length},
          {value:'level',label:t('按HSK级别着色','Color by HSK level','Warna menurut tingkat HSK'),count:shown.length}]}
        onChange={value=>change({conversionColor:value==='stage'?'':value})}/>
      <AdminSingleSelect label={t('HSK级别','HSK level','Tingkat HSK')} lang={lang} isLight={isLight} value={level} activeFilter={level!=='all'}
        displayValue={level==='all'?t('全部HSK级别','All HSK levels','Semua tingkat HSK'):undefined}
        options={[{value:'all',label:t('全部HSK级别','All HSK levels','Semua tingkat HSK'),count:visiblePoints.length},
          ...activeLevels.map(id=>({value:id,label:levelName(lang,id),count:visiblePoints.filter(point=>matchesConversionLevel(point,id)).length}))]}
        onChange={value=>change({conversionLevel:value==='all'?'':value,conversionRecord:''})}/>
      <span className="conversion-time-count" aria-live="polite">
        <b>{t(`${leadsShown} 条线索`,`${leadsShown} leads`,`${leadsShown} prospek`)}</b>{' · '}
        {t(`${withoutLeads} 段未形成线索`,`${withoutLeads} conversations without leads`,`${withoutLeads} percakapan tanpa prospek`)}
        {(level!=='all'||zoomed)&&' / '+t(`全图 ${points.length} 个点`,`${points.length} plot points in total`,`${points.length} titik seluruhnya`)}
      </span>
      <AdminSingleSelect controlId={rangeControlId} label={t('图内时间范围','Chart time range','Rentang waktu grafik')} lang={lang} isLight={isLight}
        value={draft?'custom':preset??(zoomed?'zoomed':'full')} activeFilter={!!draft||!!preset||zoomed}
        options={[{value:'full',label:t('全范围','Full range','Seluruh rentang')},
          {value:'today',label:t('今日','Today','Hari ini')},
          {value:'six_hours',label:t('近 6 小时','Last 6 hours','6 jam terakhir')},
          {value:'day',label:t('近 24 小时','Last 24 hours','24 jam terakhir')},
          ...(zoomed&&!preset?[{value:'zoomed',label:t('自定义范围','Custom range','Rentang kustom'),disabled:true}]:[]),
          {value:'custom',label:t('自定义时间','Custom time','Waktu kustom')}]}
        onChange={changeRange}/>
      <button type="button" className="monitor-button" aria-pressed={selecting} onClick={()=>{setSelecting(!selecting);setSelection(undefined);}}>
        <Scan size={14} aria-hidden="true"/>{selecting?t('取消框选','Cancel selection','Batalkan pilihan'):t('框选放大','Box zoom','Perbesar area')}
      </button>
      {(zoomed||preset||draft)&&<button type="button" className="monitor-button" onClick={reset}>
        <Maximize2 size={13} aria-hidden="true"/>{t('恢复全览','Reset view','Pulihkan tampilan')}
      </button>}
      <button type="button" className="monitor-inline" disabled={!shown.length} onClick={()=>onSelect(t('图中会话','Plotted conversations','Percakapan pada grafik'),[...shown].sort(riskOrder))}>
        {t('查看图中会话','View plotted conversations','Lihat percakapan pada grafik')}<ArrowUpRight size={13}/>
      </button>
      <AdminMetricHelp title={t('散点图图例','Scatter plot legend','Legenda sebaran')}
        label={t('散点图图例','Scatter plot legend','Legenda sebaran')} triggerText={t('图例','Legend','Legenda')}
        closeLabel={t('关闭','Close','Tutup')} open={legendOpen} onOpen={setLegendOpen}>
        <div className="conversion-time-legend" role="group" aria-label={t('散点图图例','Scatter plot legend','Legenda sebaran')}>
          <div><strong>{t('形状 · 渠道','Shape · channel','Bentuk · kanal')}</strong>
            {Object.entries(channels).map(([shape,name])=><span key={shape}><Dot shape={shape as ConversionScatterPoint['shape']} outlineOnly/>{word(lang,name)}</span>)}</div>
          <div><strong>{t('描边 · 接待','Outline · handling','Garis · penanganan')}</strong>
            {(['urgent','support'] as const).map(risk=><span key={risk}><Dot risk={risk} outlineOnly/>{riskLabel(risk)}</span>)}
            <span>{t('无描边 · 常规处理','No outline · routine','Tanpa garis · rutin')}</span></div>
          <div><strong>{mode==='stage'?t('标记 · 转化阶段','Mark · conversion stage','Penanda · tahap konversi'):t('填充 · HSK级别','Fill · HSK level','Isi · tingkat HSK')}</strong>
            {mode==='stage'?conversionStages.filter(stage=>stage!=='paid'&&chosen.some(point=>point.stage===stage)).map(stage=>
              <span key={stage}><Dot stage={stage}/>{stageLabel(stage)}</span>):allLevels.filter(id=>chosen.some(point=>point.levelGroup===id)).map(id=>
              <span key={id}><Dot level={id}/>{levelName(lang,id)}</span>)}
            {chosen.some(point=>point.stage==='paid')&&<span><Dot stage="paid"/>{stageLabel('paid')}</span>}
            {mode==='level'&&chosen.some(point=>point.stage==='anonymous')&&<span><Dot stage="anonymous"/>
              {t('空心 · 身份待关联','Hollow · identity pending','Kosong · identitas belum tertaut')}</span>}
            {mode==='level'&&(['missing_v3','unqualified'] as const).filter(stage=>chosen.some(point=>point.stage===stage)).map(stage=>
              <span key={stage}><Dot stage={stage}/>{stageLabel(stage)}</span>)}</div>
          <div><strong>{t('大小 · 近7天来信','Area · incoming in last 7 days','Ukuran · pesan dalam 7 hari')}</strong>
            {[0,5,20].map(n=><span key={n}><Dot size={conversionPointDiameter(n)} outlineOnly/>{n}</span>)}
            <span>{t('位置重合时，可从会话列表逐条查看。','Use the conversation list to inspect overlapping records.','Lihat catatan yang bertumpuk lewat daftar percakapan.')}</span>
          </div>
        </div>
      </AdminMetricHelp>
    </div>
    {draft&&<form className="conversion-time-custom" noValidate onSubmit={event=>{
      event.preventDefault();
      if(draftResult&&'range' in draftResult){clearSelection();saveView({...view,[draft.axis]:draftResult.range});closeRangeDraft();}
      else setRangeSubmitted(true);
    }}>
      <div className="conversion-time-axis-field">
        <span className="admin-field-label">{t('缩放坐标轴','Zoom axis','Sumbu perbesaran')}</span>
        <AdminSingleSelect label={t('缩放坐标轴','Zoom axis','Sumbu perbesaran')} lang={lang} isLight={isLight} value={draft.axis}
          options={[{value:'y',label:axisLabel},{value:'x',label:firstLabel}]}
          onChange={value=>editRange(value==='x'?'x':'y')}/>
      </div>
      <AdminField>{t('开始时间（WIB）','Start time (WIB)','Waktu mulai (WIB)')}
        <input type="datetime-local" value={draft.from} required aria-invalid={!!rangeError} aria-describedby={rangeError?rangeErrorId:undefined}
          onChange={event=>{setDraft({...draft,from:event.target.value});setRangeSubmitted(false);}}/>
      </AdminField>
      <AdminField>{t('结束时间（WIB）','End time (WIB)','Waktu akhir (WIB)')}
        <input type="datetime-local" value={draft.to} required aria-invalid={!!rangeError} aria-describedby={rangeError?rangeErrorId:undefined}
          onChange={event=>{setDraft({...draft,to:event.target.value});setRangeSubmitted(false);}}/>
      </AdminField>
      <button type="submit" className="monitor-button primary">{t('应用','Apply','Terapkan')}</button>
      <button type="button" className="monitor-inline" onClick={closeRangeDraft}>{t('取消','Cancel','Batal')}</button>
      {rangeError&&<small id={rangeErrorId} role="alert" className="admin-field-error">{rangeError}</small>}
    </form>}
    <figure className="conversion-time-figure">
      <figcaption><strong>{axisLabel} <small>{rangeText(view.y)}</small></strong>
        <span>{selecting?t('在图中拖出放大区域，Esc 取消','Drag a box to zoom. Esc cancels.','Seret kotak untuk memperbesar. Esc membatalkan.'):
          zoomed?t('拖动图中空白处或坐标轴平移','Drag the plot background or an axis to pan','Seret area kosong atau sumbu untuk menggeser'):
          t('虚线表示首次与末次为同一时刻','Dashed line: first and last times match','Garis putus-putus: waktu pertama dan terakhir sama')}</span>
      </figcaption>
      <div className="conversion-time-grid">
        <div className="conversion-time-y" role="group" tabIndex={0} title={axisTitle('y')} aria-label={axisLabel+' · '+axisTitle('y')}
          data-pan={panning.y} onKeyDown={event=>panKeys('y',event)} onPointerDown={event=>startDrag('y',event)} {...dragEvents}>
          {yTicks.map(time=><span key={time} style={{top:y(time)+'px'}}>{tickText(time,view.y)}</span>)}</div>
        <div className="conversion-time-plane" ref={graph} aria-label={firstLabel+' × '+axisLabel}
          data-select={selecting} data-pan={zoomed} data-x-from={view.x[0]} data-x-to={view.x[1]} data-y-from={view.y[0]} data-y-to={view.y[1]}
          onPointerDown={event=>startDrag('both',event)} {...dragEvents}>
          <svg viewBox={`0 0 ${size.width} ${size.height}`} preserveAspectRatio="none" className="conversion-time-lines" aria-hidden="true">
            {xTicks.map(time=><line key={'x'+time} x1={x(time)} x2={x(time)} y1="0" y2={size.height}/>)}
            {yTicks.map(time=><line key={'y'+time} x1="0" x2={size.width} y1={y(time)} y2={y(time)}/>)}
            {diagonalTo>diagonalFrom&&<line className="conversion-time-diagonal" x1={x(diagonalFrom)} y1={y(diagonalFrom)} x2={x(diagonalTo)} y2={y(diagonalTo)}/>}
          </svg>
          {!shown.length&&<p className="conversion-time-empty" role="status">{t('当前范围没有可显示的会话。','No conversations are visible in this range.','Tidak ada percakapan yang terlihat dalam rentang ini.')}</p>}
          {shown.map(item=>{
            const last=conversionPointTime(item,axis);
            const diameter=conversionPointDiameter(item.recent);
            const identity=item.displayIdentity?.name??item.displayIdentity?.contact;
            const label=[identity,stageLabel(item.stage),word(lang,channels[item.shape]),firstLabel+' '+exact.format(item.first)].filter(Boolean).join(' · ');
            const target=Math.max(diameter,17);
            return <button key={item.id} type="button" className="conversion-time-point" data-risk={item.risk}
              data-point-id={item.id} data-point-kind={item.isLead?'lead':'conversation'} data-point-size={diameter}
              data-first={item.first} data-latest={last.at} data-sender={last.actor} aria-label={label}
              aria-describedby={previewPoint?.id===item.id?previewId:undefined}
              onPointerEnter={event=>{if(event.pointerType!=='touch')showPreview(item.id,event.currentTarget);}}
              onPointerLeave={event=>{if(!event.currentTarget.matches(':focus-visible'))hidePreview(item.id);}}
              onFocus={event=>showPreview(item.id,event.currentTarget)}
              onBlur={event=>{if(!document.getElementById(previewId)?.contains(event.relatedTarget))hidePreview(item.id);}}
              onKeyDown={event=>{
                if(event.key!=='Tab'||event.shiftKey||previewPoint?.id!==item.id)return;
                const firstLink=document.getElementById(previewId)?.querySelector('a');
                if(firstLink){event.preventDefault();firstLink.focus();}
              }}
              onClick={()=>{setPreview(undefined);if(!selecting)onSelect(stageLabel(item.stage),[item]);}}
              style={{left:x(item.first),top:y(last.at),width:target,height:target}}>
              <Dot shape={item.shape} size={diameter} risk={item.risk} stage={item.stage} pulse={hasViewedPlot&&pulseIds.has(item.id)}
                level={mode==='level'?item.levelGroup:undefined}/>
            </button>;
          })}
          {selectionBox&&<span className="conversion-time-selection" style={selectionBox} aria-hidden="true"/>}
        </div>
        <div className="conversion-time-x" role="group" tabIndex={0} title={axisTitle('x')} aria-label={firstLabel+' · '+axisTitle('x')}
          data-pan={panning.x} onKeyDown={event=>panKeys('x',event)} onPointerDown={event=>startDrag('x',event)} {...dragEvents}>
          {xTicks.map(time=><span key={time} style={{left:x(time)+'px'}}>{tickText(time,view.x)}</span>)}</div>
      </div>
      <strong className="conversion-time-x-label">{firstLabel} <small>{rangeText(view.x)}</small></strong>
    </figure>
    {preview&&previewPoint&&previewTime&&<ConversionChartPreview id={previewId} anchor={preview.anchor} isLight={isLight}
      title={previewName??stageLabel(previewPoint.stage)} status={previewName?stageLabel(previewPoint.stage):undefined}
      hold={holdPreview} leave={()=>hidePreview(previewPoint.id)}
      links={!demo&&previewThreads.length>0?previewThreads.map(row=>
        <a key={row.channel} className="monitor-inline" href={monitorThreadUrl(row.channel,row.id,lang)} onClick={()=>onNavigate(row)}>
          {previewThreads.length===1?t('打开会话','Open conversation','Buka percakapan'):row.channel==='web'?
            t('打开官网Chat','Open website Chat','Buka Chat situs'):t('打开WhatsApp','Open WhatsApp','Buka WhatsApp')}
          <ArrowUpRight size={13} aria-hidden="true"/>
        </a>):undefined}>
      {previewIdentity?.name&&previewIdentity.contact&&<>
        <dt>{t('联系方式','Contact','Kontak')}</dt><dd>{previewIdentity.contact}</dd>
      </>}
      <dt>{t('渠道','Channel','Kanal')}</dt><dd>{word(lang,channels[previewPoint.shape])}</dd>
      {previewPoint.orderAmounts&&<ConversionOrderMoney amounts={previewPoint.orderAmounts} lang={lang} view={conversionView}/>}
      <dt>{firstLabel}</dt><dd>{exact.format(previewPoint.first)} WIB</dd>
      <dt>{axisLabel}</dt><dd>{exact.format(previewTime.at)} WIB <small>{previewTime.actor==='customer'?t('客户','Customer','Pelanggan'):'UPER'}</small></dd>
      <dt>{t('近7天来信','Messages in last 7 days','Pesan 7 hari terakhir')}</dt><dd><b>{previewPoint.recent}</b></dd>
      <dt>{t('HSK级别','HSK level','Tingkat HSK')}</dt><dd>{previewPoint.levels.join(' / ')||levelName(lang,'unknown')}</dd>
      <dt>{t('接待状态','Reception status','Status penanganan')}</dt><dd><span className="admin-status" data-tone={
        previewPoint.risk==='urgent'?'danger':previewPoint.risk==='support'?'warning':previewPoint.risk==='staff'?'info':undefined
      }>{riskLabel(previewPoint.risk)}</span></dd>
    </ConversionChartPreview>}
  </div>;
}
