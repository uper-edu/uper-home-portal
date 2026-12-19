import {Fragment,useMemo,useState} from 'react';
import {X} from 'lucide-react';
import {layoutJourney,traceJourney,type PathColumn,type PathNode,type PathBand} from '../../utils/journeyMap';
import {journeyFacets,type JourneyFacet,type JourneyPath,type JourneySlice} from '../../utils/journeyReport';
import {consultationFactText} from '../../utils/consultationPresentation';
import type {CrmLanguage} from '../../utils/crmLanguage';
import {AdminCountRate,adminCountRate} from '../admin/AdminCountRate';
import {AdminSingleSelect} from '../admin/AdminSingleSelect';
import {journeyT} from './CustomerJourney';

export function pathLabels(lang:CrmLanguage,ads:Map<string,string>){
  const t=journeyT(lang);
  const duplicateNames=new Map<string,number>();
  for(const label of ads.values())duplicateNames.set(label,(duplicateNames.get(label)??0)+1);
  const adLabel=(id:string)=>{
    const label=ads.get(id);
    if(!label)return id;
    return (duplicateNames.get(label)??0)>1?label+' · '+id.slice(-6):label;
  };
  const heading={
    origin:t('来源渠道','Source','Sumber'),advert:t('获客广告','Entry ad','Iklan awal'),
    level:t('意向级别','Level interest','Minat level'),format:t('意向班型','Class interest','Minat kelas'),
    registered:t('报名','Registration','Pendaftaran'),paid:t('首次付费','First payment','Pembayaran pertama')
  };
  const name=(key:PathColumn,id:string)=>{
    if(id==='unknown')return t('未记录','Not recorded','Belum tercatat');
    if(key==='origin'){
      const names:Record<string,string>={manual:t('销售手工录入','Entered by sales','Dicatat oleh sales'),web:t('网站来源未知','Web, no platform','Web tanpa platform'),whatsapp:'WhatsApp',google:'Google',tiktok:'TikTok',youtube:'YouTube'};
      return names[id]??id;
    }
    if(key==='advert')return id==='none'?t('无广告记录','No ad recorded','Tanpa catatan iklan'):
      id==='unmatched'?t('未匹配广告','Unmatched ad','Iklan belum cocok'):adLabel(id);
    if(key==='format')return consultationFactText('format',id.split('+'),lang);
    if(key==='level')return id.startsWith('opportunity_')?
      id.slice('opportunity_'.length)+' · '+t('商机','Opportunity','Peluang'):id.replaceAll('+',' / ');
    if(key==='registered')return id==='true'?t('已报名','Registered','Mendaftar'):t('未报名','No registration','Belum mendaftar');
    return id==='true'?t('已首购','First purchase','Pembelian pertama'):t('未首购','No purchase','Belum membeli');
  };
  return {heading,name};
}

function ribbon({y1:a,y2:b,count}:PathBand,unit:number){
  const h=count*unit;
  return `M0 ${a} C44 ${a} 56 ${b} 100 ${b} v${h} C56 ${b+h} 44 ${a+h} 0 ${a+h} Z`;
}
type Props={
  paths:JourneyPath[];slice:JourneySlice;labels:ReturnType<typeof pathLabels>;lang:CrmLanguage;isLight:boolean;
  onChange:(next:JourneySlice)=>void;onOpen:(stage:'registered'|'buyers')=>void;
};
export function JourneyMap({paths,slice,labels,lang,isLight,onChange,onOpen}:Props){
  const {columns,height,total,unit}=useMemo(()=>layoutJourney(paths),[paths]);
  const [peek,preview]=useState<{key:JourneyFacet;node:PathNode}>();
  const active=peek&&columns.some(c=>c.nodes.includes(peek.node))?peek:undefined;
  const trace=useMemo(()=>active?traceJourney(columns,paths,{[active.key]:active.node.id}):null,[columns,paths,active]);
  const {name,heading}=labels,t=journeyT(lang);
  const set=(key:JourneyFacet,id:string)=>{
    const next={...slice};
    if(slice[key]===id)delete next[key];
    else next[key]=id;
    preview(undefined);onChange(next);
  };
  const tones={
    paid:t('已首购','First purchase','Pembelian pertama'),
    registered:t('报名未首购','Registered, no purchase','Mendaftar, belum membeli'),
    other:t('未报名未首购','Neither','Belum mendaftar atau membeli')
  };
  if(!columns.length)return null;
  const sizes=columns.flatMap((c,i)=>[...(i?['minmax(32px, 1fr)']:[]),c.key==='advert'?'clamp(130px,16cqw,210px)':
    c.key==='paid'||c.key==='registered'?'clamp(84px,9cqw,126px)':'clamp(115px,12cqw,160px)']).join(' ');
  return <section className="journey-map" aria-label={t('来源、课程意向与转化','Acquisition, interests and outcomes','Sumber, minat, dan konversi')}>
    <div className="journey-map-key">
      {active?<span aria-live="polite"><b>{name(active.key,active.node.id)} · {active.node.count}</b>
        {heading.registered} <AdminCountRate count={active.node.registered} base={active.node.count}/>
        {heading.paid} <AdminCountRate count={active.node.buyers} base={active.node.count}/>
      </span>:<span>{t('悬停看去向，点击节点组合筛选，线宽表示人数。缺少平台记录时按接待入口展示。','Hover to trace. Click to combine. Width shows people. Missing platforms use the entry channel.','Arahkan untuk menelusuri, klik untuk memilih. Lebar pita menunjukkan jumlah. Kanal masuk menggantikan platform yang kosong.')}</span>}
      <div><span>{t('观察期内','In window','Dalam periode')}</span>{Object.entries(tones).map(([tone,text])=><span key={tone}><i data-tone={tone}/>{text}</span>)}</div>
    </div>
    <div className="journey-map-scroll">
      <div className="journey-columns" style={{gridTemplateColumns:sizes}}>
        {columns.map(({key,nodes,bands,extra},i)=>{
          const binary=key==='registered'||key==='paid';
          const label=(id:string)=>id==='rest'?t('其他','Other','Lainnya')+' ('+extra.length+')':name(key,id);
          const next=columns[i+1];
          return <Fragment key={key}>
            <div className="journey-column">
              <h4>{heading[key]}</h4>
              <div style={{height}}>
                {nodes.map(node=>{
                  const n=trace?(trace.nodes.get(node)??{...node,count:0,buyers:0,registered:0}):node;
                  const over=()=>{if(!binary&&node.id!=='rest')preview({key,node})};
                  const clear=()=>preview(undefined);
                  const selected=!binary&&slice[key]===n.id;
                  const title=label(n.id),positive=n.id==='true';
                  const stats=title+' · '+n.count+' · '+heading.registered+' '+n.registered+' ('+adminCountRate(n.registered,n.count)+') · '+heading.paid+' '+n.buyers+' ('+adminCountRate(n.buyers,n.count)+')';
                  const text=<>
                    <span><bdi>{title}</bdi>{!binary&&<strong>{n.count}</strong>}</span>
                    {binary?<AdminCountRate count={n.count} base={active?.node.count??total}/>:
                      <small>{t('首购','Paid','Beli')} <AdminCountRate count={n.buyers} base={n.count}/></small>}
                  </>;
                  return <div className={'journey-map-node'+(selected||active?.node===node?' is-traced':'')} key={n.id} data-end={binary?n.id:undefined}
                    style={{top:n.y,opacity:trace&&!trace.nodes.has(node) ? .38 : undefined}}>
                    <i style={{height:Math.max(1,n.count*unit)}} aria-hidden="true"/>
                    {n.id==='rest'&&!binary?<AdminSingleSelect lang={lang} isLight={isLight} searchable value="" label={heading[key]}
                      options={[{value:'',label:title+' · '+n.count},...extra.map(r=>({value:r.id,label:label(r.id),description:String(r.count)}))]}
                      onChange={id=>{if(id)set(key,id)}}/>:binary&&!positive?<div title={stats}>{text}</div>:
                      <button type="button" onMouseEnter={over} onMouseLeave={clear} onFocus={over} onBlur={clear} title={stats} aria-label={stats} aria-pressed={binary?undefined:selected} aria-haspopup={binary?'dialog':undefined}
                        onClick={()=>binary?onOpen(key==='paid'?'buyers':'registered'):set(key,n.id)}>{text}</button>}
                  </div>
                })}
              </div>
            </div>
            {next&&<svg className="journey-ribbons" height={height} viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden="true">
              {bands.map((band,index)=><path key={index} data-tone={band.tone} style={trace?{opacity:.08}:undefined} d={ribbon(band,unit)}>
                <title>{label(band.from.id)} → {band.to.id==='rest'?t('其他','Other','Lainnya'):name(next.key,band.to.id)} · {tones[band.tone]} {band.count}</title>
              </path>)}
              {trace&&bands.map((band,index)=>{
                const count=trace.bands.get(band);
                return count?<path key={'active'+index} data-tone={band.tone} style={{opacity:.9}} d={ribbon({...band,count},unit)}/>:null;
              })}
            </svg>}
          </Fragment>;
        })}
      </div>
    </div>
  </section>;
}

export function JourneySelection({slice,onChange,labels,lang}:Pick<Props,'slice'|'onChange'|'labels'|'lang'>){
  return <>{journeyFacets.map(k=>slice[k]&&<button type="button" key={k} className="journey-filter"
    aria-label={journeyT(lang)('取消筛选','Remove filter','Hapus filter')+' '+labels.name(k,slice[k])}
    onClick={()=>{const next={...slice};delete next[k];onChange(next)}}>
    {labels.name(k,slice[k])}<X size={13}/>
  </button>)}</>;
}
