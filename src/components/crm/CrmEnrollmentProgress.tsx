import {AdminStatus} from '../AdminStatus';
import {AdminRowAction} from '../admin/AdminListControl';
import {CrmSalesStage} from './CrmSalesStage';
import {useCrmUiText} from './CrmUiLanguage';
import {enrollmentProgressLabels,enrollmentProgressStates,enrollmentProgressTone,type EnrollmentBusinessProgress} from '../../utils/crmEnrollmentProgress';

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
  <div className="crm-enrollment-business-main">
   {one?<AdminRowAction href={list+'&'+new URLSearchParams({opportunity:one.id})}>{one.level}</AdminRowAction>:progress.opportunityCount>1?<AdminRowAction href={list}>{ui('商机')} · {progress.opportunityCount}</AdminRowAction>:null}
   <CrmEnrollmentProgressStates progress={progress} lang={lang}/>
  </div>
  {(progress.orderCount>1||progress.opportunityCount>1)&&<span className="crm-work-muted" title={ui('订单数量包含已取消、过期及退款订单，不代表成交数量')}>
    {ui('商机')} {progress.opportunityCount} · {ui('订单数量')} {progress.orderCount}
  </span>}
  <div className="crm-enrollment-sales-record" aria-label={ui('销售跟进')}><span className="crm-work-muted">{ui('销售跟进')}：</span>
   {progress.salesStages.length?progress.salesStages.map(({stage,count},i)=><span key={stage??'unknown'} className="crm-enrollment-sales-stage">
    {i>0&&<span aria-hidden="true"> · </span>}{stage?<CrmSalesStage stage={stage} lang={lang}/>:<span className="crm-work-muted">{ui('未记录销售跟进')}</span>}
    {progress.salesStages.length>1&&<span> · {count}</span>}
   </span>):<span className="crm-work-muted">{ui('未记录销售跟进')}</span>}
  </div>
 </div>;
}
