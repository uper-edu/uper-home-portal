import {useEffect,useState} from 'react';
import {AdminEditor} from '../admin/AdminEditor';
import {AdminListState,AdminListTable} from '../admin/AdminList';
import {AdminRefreshAction} from '../admin/AdminRefreshAction';
import type {EnrollmentSalesAssistanceRow} from '../../utils/crmEnrollmentManagement';
import type {CrmLanguage} from '../../utils/crmLanguage';
import {enrollmentCopy} from '../../utils/enrollmentCatalog';

type Report={state:'loading'|'error'|'denied'}|{state:'loaded';rows:EnrollmentSalesAssistanceRow[]};
export function CrmEnrollmentSalesAssistance({lang,light,onClose}:{lang:CrmLanguage;light:boolean;onClose:()=>void}) {
  const [report,setReport]=useState<Report>({state:'loading'});
  const [revision,setRevision]=useState(0);
  const t=(zh:string,en:string,id:string)=>enrollmentCopy(lang,[zh,en,id]);
  const title=t('销售协助统计','Sales assistance report','Laporan pendampingan penjualan');
  const refresh=()=>{setReport({state:'loading'});setRevision(value=>value+1);};
  useEffect(()=>{
    const controller=new AbortController();
    void (async()=>{
      try {
        const response=await fetch('/api/crm/enrollment/sales-assistance',{cache:'no-store',signal:controller.signal});
        if(response.status===401||response.status===403){
          if(!controller.signal.aborted)setReport({state:'denied'});
          return;
        }
        if(!response.ok)throw Error('Could not load sales assistance');
        const {rows}=await response.json();
        if(!controller.signal.aborted)setReport({state:'loaded',rows});
      }catch{
        if(!controller.signal.aborted)setReport({state:'error'});
      }
    })();
    return ()=>controller.abort();
  },[revision]);
  return <AdminEditor variant="drawer" lang={lang} light={light} title={title} onClose={onClose}
    description={t('累计统计自助报名链接带来的订单。足额确认每笔订单只计一次。',
      'All-time orders from assisted self-enrollment links. Each order counts once when fully paid.',
      'Total pesanan dari tautan pendaftaran mandiri dengan pendampingan. Setiap pesanan dihitung sekali saat lunas.')}
    footer={<AdminRefreshAction label={t('刷新','Refresh','Segarkan')} loading={report.state==='loading'} onClick={refresh}/>}>
    {report.state!=='loaded'?<AdminListState lang={lang} state={report.state} onRetry={refresh}/>
      :report.rows.length===0?<AdminListState lang={lang} state="empty"
        message={t('尚无通过销售协助链接提交的报名。','No enrollments submitted via sales assistance links yet.','Belum ada pendaftaran melalui tautan pendampingan penjualan.')}/>
      :<AdminListTable label={title} headers={[
        t('协助销售','Assisting salesperson','Staf penjualan pendamping'),
        {label:t('报名订单','Enrollment orders','Pesanan pendaftaran'),numeric:true},
        {label:t('足额确认订单','Fully paid orders','Pesanan lunas'),numeric:true},
      ]}>
        {report.rows.map(row=><tr key={row.employeeId}><td>{row.displayName}</td>
          <td className="crm-list-number">{row.applications.toLocaleString(lang)}</td>
          <td className="crm-list-number">{row.fullyPaid.toLocaleString(lang)}</td></tr>)}
      </AdminListTable>}
  </AdminEditor>;
}
