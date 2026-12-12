import {useEffect,useRef,useState,type ReactNode} from 'react';
import {ArrowDown,ArrowUp,Check,GripVertical,LayoutGrid,RotateCcw} from 'lucide-react';
import {monitorApi} from '../../../utils/consultationMonitor';
import {monitorOverviewBlocks,moveMonitorBlock,readMonitorLayout,
  type MonitorOverviewBlock,type MonitorLayout} from '../../../utils/consultationMonitorLayout';
import type {CrmLanguage} from '../../../utils/crmLanguage';
import {word,type Words} from './monitorText';

const titles:Record<MonitorOverviewBlock,Words>={
  attention:['优先关注','Needs attention','Perlu perhatian'],
  conversion:['咨询转化全览与线索分布','Consultation conversion and lead distribution','Konversi dan sebaran prospek'],
  summary:['咨询会话全貌','Consultation at a glance','Gambaran konsultasi'],
  topics:['咨询流程与专题','Consultation flow and topics','Alur dan topik konsultasi'],
};
const same=(a:MonitorOverviewBlock[],b:MonitorOverviewBlock[])=>a.every((id,index)=>id===b[index]);
const layoutUrl=monitorApi+'/layout';

export function MonitorOverviewLayout({lang,blocks,active=true}:{lang:CrmLanguage;blocks:Record<MonitorOverviewBlock,ReactNode>;active?:boolean}){
  const t=(...text:Words)=>word(lang,text);
  const [current,setCurrent]=useState<MonitorLayout>();
  const [draft,setDraft]=useState<MonitorOverviewBlock[]>();
  const [retry,setRetry]=useState(0);
  const [readFailed,setReadFailed]=useState(false);
  const [saving,setSaving]=useState(false);
  const [feedback,setFeedback]=useState<'saved'|'conflict'|'unknown'>();
  const [dropTarget,setDropTarget]=useState<MonitorOverviewBlock>();
  const [announcement,setAnnouncement]=useState('');
  const handles=useRef<Partial<Record<MonitorOverviewBlock,HTMLButtonElement>>>({});
  const drag=useRef<{id:MonitorOverviewBlock;x:number;y:number}|null>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const draftRevision=useRef(0);
  const focus=useRef<MonitorOverviewBlock|'trigger'|null>(null);
  const read=async(signal?:AbortSignal)=>{
    const response=await fetch(layoutUrl,{cache:'no-store',signal});
    if(!response.ok)throw Error('monitor_layout_unavailable');
    return readMonitorLayout(await response.json());
  };
  useEffect(()=>{
    if(!active)return;
    const controller=new AbortController();
    setReadFailed(false);
    void read(controller.signal).then(layout=>{if(!controller.signal.aborted)setCurrent(layout);})
      .catch(()=>{if(!controller.signal.aborted)setReadFailed(true);});
    return ()=>controller.abort();
  },[retry,active]);
  useEffect(()=>{
    const target=focus.current;
    if(target==='trigger')trigger.current?.focus({preventScroll:true});
    else if(target)handles.current[target]?.focus({preventScroll:true});
    focus.current=null;
  },[draft]);
  const order=draft??current?.order??monitorOverviewBlocks;
  const stopDrag=()=>{drag.current=null;setDropTarget(undefined);};
  const targetAt=(x:number,y:number)=>{
    const origin=drag.current;
    if(!origin||Math.hypot(x-origin.x,y-origin.y)<5)return;
    const target=document.elementFromPoint(x,y)?.closest<HTMLElement>('.monitor-layout-blocks[data-editing=true] > [data-monitor-block]');
    const id=target?.dataset.monitorBlock as MonitorOverviewBlock|undefined;
    return id&&id!==origin.id&&order.includes(id)?id:undefined;
  };
  const move=(id:MonitorOverviewBlock,index:number,keyboard=false)=>{
    if(!draft||saving)return;
    const next=moveMonitorBlock(draft,id,index);
    if(next===draft)return;
    if(keyboard)focus.current=id;
    setDraft(next);
    setAnnouncement(t(
      `${word(lang,titles[id])}已移至第 ${index+1} 位`,
      `${word(lang,titles[id])} moved to position ${index+1}`,
      `${word(lang,titles[id])} dipindah ke posisi ${index+1}`
    ));
  };
  const close=()=>{focus.current='trigger';setDraft(undefined);stopDrag();};
  const save=async()=>{
    if(!draft||!current||saving)return;
    setSaving(true);
    setFeedback(undefined);
    try{
      const response=await fetch(layoutUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({order:draft,revision:draftRevision.current})});
      if(response.status===409){
        const updated=readMonitorLayout(await response.json());
        draftRevision.current=updated.revision;setCurrent(updated);setFeedback('conflict');return;
      }
      if(!response.ok)throw Error('monitor_layout_unavailable');
      setCurrent(readMonitorLayout(await response.json()));setFeedback('saved');close();
    }catch{
      const recorded=await read().catch(()=>undefined);
      if(recorded&&same(recorded.order,draft)){
        setCurrent(recorded);setFeedback('saved');close();
      }else{
        if(recorded){draftRevision.current=recorded.revision;setCurrent(recorded);}
        setFeedback('unknown');
      }
    }finally{setSaving(false);}
  };
  const editLabel=t('调整布局','Adjust layout','Atur tata letak');
  if(!active)return null;
  return <div className="monitor-overview-layout">
    <div className="monitor-layout-toolbar">
      {draft?<><div><strong>{editLabel}</strong><p>{t('拖动把手，或用上移、下移调整。保存后随账号记住此顺序。','Drag a handle or use the move buttons. Saving keeps the order with your account.','Seret pegangan atau gunakan tombol pindah. Urutan tersimpan pada akun Anda.')}</p></div>
        <div className="monitor-layout-actions">
          <button type="button" className="monitor-button" disabled={saving||same(draft,[...monitorOverviewBlocks])}
            onClick={()=>{stopDrag();setDraft([...monitorOverviewBlocks]);setAnnouncement(t('已恢复默认顺序，待保存','Default order restored, pending save','Urutan awal dipulihkan, menunggu simpan'));}}>
            <RotateCcw size={15}/>{t('恢复默认','Restore default','Pulihkan bawaan')}
          </button>
          <button type="button" className="monitor-button" disabled={saving} onClick={()=>{setFeedback(undefined);close();}}>{t('取消','Cancel','Batal')}</button>
          <button type="button" className="monitor-button primary" disabled={saving||!current||same(draft,current.order)} onClick={()=>void save()}>
            <Check size={16}/>{saving?t('保存中…','Saving…','Menyimpan…'):t('保存布局','Save layout','Simpan tata letak')}
          </button>
        </div></>:<>
        {feedback==='saved'&&<span className="admin-status" data-tone="success" role="status"><Check size={14}/>{t('布局已保存','Layout saved','Tata letak tersimpan')}</span>}
        {readFailed?<button type="button" className="monitor-button" onClick={()=>setRetry(n=>n+1)}>{t('重新读取布局','Reload layout','Muat ulang tata letak')}</button>:
          <button type="button" className="monitor-button" ref={trigger} disabled={!current} onClick={()=>{if(current){setFeedback(undefined);draftRevision.current=current.revision;focus.current=current.order[0];setDraft([...current.order]);}}}><LayoutGrid size={16}/>{editLabel}</button>}
      </>}
    </div>
    {draft&&(feedback==='conflict'||feedback==='unknown')&&<p className="monitor-notice" data-tone="warning" role="alert">
      {feedback==='conflict'?t('另一个窗口更新了顺序。当前调整已保留，可再次保存或取消。','Another window updated the order. Save your draft again or cancel.','Jendela lain mengubah urutan. Simpan ulang draf atau batalkan.'):
        t('暂未确认保存结果，调整已保留。','Saving is unconfirmed. Your draft is still here.','Penyimpanan belum terkonfirmasi. Draf tetap tersimpan.')}
    </p>}
    <span className="sr-only" role="status">{announcement}</span>
    <div className="monitor-layout-blocks" data-editing={!!draft}>
      {order.map((id,index)=><div key={id} data-monitor-block={id} data-drop={id===dropTarget||undefined}>
        {draft&&<div className="monitor-layout-item">
          <button type="button" className="monitor-layout-handle" disabled={saving} ref={node=>{if(node)handles.current[id]=node;else delete handles.current[id];}}
            aria-label={t('移动','Move','Pindahkan')+' · '+word(lang,titles[id])}
            onPointerDown={event=>{
              if(event.button!==0||!event.isPrimary)return;
              drag.current={id,x:event.clientX,y:event.clientY};
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={event=>{if(drag.current?.id===id)setDropTarget(targetAt(event.clientX,event.clientY));}}
            onPointerUp={event=>{
              const target=targetAt(event.clientX,event.clientY);
              if(target&&drag.current?.id===id)move(id,order.indexOf(target));
              stopDrag();
            }}
            onPointerCancel={stopDrag} onLostPointerCapture={stopDrag}
            onKeyDown={event=>{if(event.key==='ArrowUp'||event.key==='ArrowDown'){event.preventDefault();move(id,index+(event.key==='ArrowUp'?-1:1),true);}}}>
            <GripVertical size={20} aria-hidden="true"/>
          </button>
          <div><strong>{word(lang,titles[id])}</strong>{id==='conversion'&&<small>{t('柱图和散点图一起移动','Both charts move together','Kedua grafik dipindah bersama')}</small>}</div>
          <button type="button" className="monitor-button" disabled={saving||index===0} aria-label={t('上移','Move up','Naikkan')+' · '+word(lang,titles[id])} onClick={()=>move(id,index-1,true)}><ArrowUp size={16}/></button>
          <button type="button" className="monitor-button" disabled={saving||index===order.length-1} aria-label={t('下移','Move down','Turunkan')+' · '+word(lang,titles[id])} onClick={()=>move(id,index+1,true)}><ArrowDown size={16}/></button>
        </div>}
        <div hidden={!!draft}>{blocks[id]}</div>
      </div>)}
    </div>
  </div>;
}
