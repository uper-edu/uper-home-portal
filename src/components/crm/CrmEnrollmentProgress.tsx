import {enrollmentClassStart,enrollmentClassStartLabel,enrollmentCourseTitle} from '../../utils/enrollmentCatalog';
import {enrollmentDateFormatter,enrollmentTimeZone} from '../../utils/enrollmentDateFormat';
import {AdminStatus} from '../AdminStatus';
import {AdminRowAction} from '../admin/AdminListControl';
import {CrmSalesStage} from './CrmSalesStage';
import {useCrmUiText} from './CrmUiLanguage';
import {enrollmentProgressLabels,enrollmentProgressStates,enrollmentProgressTone,type EnrollmentBusinessProgress,type EnrollmentWorklistItem} from '../../utils/crmEnrollmentProgress';

export function CrmEnrollmentProgressStates({progress,lang}:{progress:EnrollmentBusinessProgress;lang:string}){
 const ui=useCrmUiText(lang),multiple=progress.recordCount>1;
 const states=enrollmentProgressStates.filter(state=>progress.counts[state]);
 return <div className="crm-enrollment-progress-states" aria-label={ui('报名／付款进度')}>
  {states.length?states.map(state=><AdminStatus key={state} tone={enrollmentProgressTone(state)} showDot={false}>
    {ui(enrollmentProgressLabels[state])}{multiple&&<> · {progress.counts[state]}</>}
  </AdminStatus>):<span className="crm-work-muted">{ui('尚未生成订单')}</span>}
 </div>;
}
export function CrmCustomerEnrollmentProgress({progress,customerId,lang}:{progress:EnrollmentBusinessProgress;customerId:string;lang:string}){
 const ui=useCrmUiText(lang),list='/crm?'+new URLSearchParams({tab:'opportunities',customerId,opportunityOwner:'all',opportunityStatus:'all'}),one=progress.onlyOpportunity;
 return <div className="crm-enrollment-business">
  {progress.worklist?<CustomerCurrentProgress progress={progress} list={list} customerId={customerId} lang={lang}/>:<>
   <div className="crm-enrollment-business-main">
    {one?<AdminRowAction href={list+'&'+new URLSearchParams({opportunity:one.id})}>{one.level}</AdminRowAction>:progress.opportunityCount>1?<AdminRowAction href={list}>{ui('商机')} · {progress.opportunityCount}</AdminRowAction>:null}
    <CrmEnrollmentProgressStates progress={progress} lang={lang}/>
   </div>
   {(progress.orderCount>1||progress.opportunityCount>1)&&<span className="crm-work-muted" title={ui('订单数量包含已取消、过期及退款订单，不代表成交数量')}>
    {ui('商机')} {progress.opportunityCount} · {ui('订单数量')} {progress.orderCount}
   </span>}
  </>}
  <div className="crm-enrollment-sales-record" aria-label={ui('销售跟进')}><span className="crm-work-muted">{ui('销售跟进')}：</span>
   {progress.salesStages.length?progress.salesStages.map(({stage,count},i)=><span key={stage??'unknown'} className="crm-enrollment-sales-stage">
    {i>0&&<span aria-hidden="true"> · </span>}{stage?<CrmSalesStage stage={stage} lang={lang}/>:<span className="crm-work-muted">{ui('未记录销售跟进')}</span>}
    {progress.salesStages.length>1&&<span> · {count}</span>}
   </span>):<span className="crm-work-muted">{ui('未记录销售跟进')}</span>}
  </div>
  {progress.worklist&&<CustomerEnrollmentHistory progress={progress} list={list} customerId={customerId} lang={lang}/>}
 </div>;
}

function CustomerCurrentProgress({progress,list,customerId,lang}:{progress:EnrollmentBusinessProgress;list:string;customerId:string;lang:string}){
 const ui=useCrmUiText(lang),w=progress.worklist!,language=lang==='en'?'en':lang==='id'?'id':'zh';
 const historyLink=progress.opportunityCount?list:'/crm?'+new URLSearchParams({tab:'leads',lead:customerId});
 const label=(row:EnrollmentWorklistItem)=>{
  if(!row.class)return row.level??'';
  const start=enrollmentClassStart(row.class);
  return [enrollmentCourseTitle(row.class,language),start&&enrollmentDateFormatter(language,'shortDayWithYear',row.class.timeZone??enrollmentTimeZone).format(start)].filter(Boolean).join(' · ');
 };
 const visible=w.current.slice(0,2);
 return <>
  <div className="crm-enrollment-current" aria-label={ui('当前报名进展')}>
   {visible.map(row=>{
    const title=label(row),stateLabel=row.state==='no_order'?'当前无有效订单':row.state==='closed_balance'?'订单已结束 · 款项待核对':enrollmentProgressLabels[row.state];
    const tone=row.state==='no_order'?'neutral':row.state==='closed_balance'?'warning':enrollmentProgressTone(row.state);
    return <div className="crm-enrollment-current-row" key={row.key}>
     {title&&(row.opportunityId?<AdminRowAction href={list+'&'+new URLSearchParams({opportunity:row.opportunityId})} title={row.class?enrollmentClassStartLabel(row.class,language):undefined}>{title}</AdminRowAction>:<span className="crm-work-muted">{title}</span>)}
     <AdminStatus tone={tone} showDot={false}>{ui(stateLabel)}{row.count>1&&<> · {row.count}</>}</AdminStatus>
    </div>;
   })}
   {!visible.length&&(w.confirmed?<AdminRowAction href={historyLink}><AdminStatus tone="success" showDot={false}>{ui('已付清 · 报名确认')}{w.confirmed>1&&<> · {w.confirmed}</>}</AdminStatus></AdminRowAction>:<span className="crm-work-muted">{ui(w.historyOrders||w.historyRequests?'当前无待处理报名':'尚未生成订单')}</span>)}
  </div>

 </>;
}

function CustomerEnrollmentHistory({progress,list,customerId,lang}:{progress:EnrollmentBusinessProgress;list:string;customerId:string;lang:string}){
 const ui=useCrmUiText(lang),w=progress.worklist!,remaining=w.current.slice(2).reduce((sum,row)=>sum+row.count,0);
 const historyLink=progress.opportunityCount?list:'/crm?'+new URLSearchParams({tab:'leads',lead:customerId});
 return <>
  {(remaining>0||w.confirmed>0&&w.current.length>0||w.historyOrders>0||w.historyRequests>0)&&<div className="crm-enrollment-history">
   {remaining>0&&<AdminRowAction href={list}>{ui('其他待处理事项')} {remaining}</AdminRowAction>}
   {w.confirmed>0&&w.current.length>0&&<AdminRowAction href={historyLink}>{ui('已确认报名')} {w.confirmed}</AdminRowAction>}
   {w.historyOrders>0&&<AdminRowAction href={historyLink} title={ui('查看该客户的全部商机和订单')}>{ui('历史已结束订单')} {w.historyOrders}</AdminRowAction>}
   {w.historyRequests>0&&<AdminRowAction href={historyLink}>{ui('已结束候补／需求')} {w.historyRequests}</AdminRowAction>}
  </div>}
 </>;
}
