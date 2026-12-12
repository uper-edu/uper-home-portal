import {useEffect,useState} from 'react';
import {AdminDisclosure} from '../admin/AdminDisclosure';
import {formatCurrency} from '../../utils/currency';
import {AdminEditor} from '../admin/AdminEditor';
import {AdminListState,AdminListTable} from '../admin/AdminList';
import {AdminRefreshAction} from '../admin/AdminRefreshAction';
import type {EnrollmentSalesAssistanceRow} from '../../utils/crmEnrollmentManagement';
import type {CrmLanguage} from '../../utils/crmLanguage';
import {enrollmentCopy} from '../../utils/enrollmentCatalog';

type Report={state:'loading'|'error'|'denied'}|{state:'loaded';rows:EnrollmentSalesAssistanceRow[];paths:any[]};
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
        const [response,outcomes]=await Promise.all(['/api/crm/enrollment/sales-assistance','/api/crm/enrollment/attribution-outcomes'].map(url=>fetch(url,{cache:'no-store',signal:controller.signal})));
        if([response.status,outcomes.status].some(status=>status===401||status===403)){
          if(!controller.signal.aborted)setReport({state:'denied'});
          return;
        }
        if(!response.ok||!outcomes.ok)throw Error('Could not load sales assistance');
        const [{rows},{rows:paths}]=await Promise.all([response.json(),outcomes.json()]);
        if(!controller.signal.aborted)setReport({state:'loaded',rows,paths});
      }catch{
        if(!controller.signal.aborted)setReport({state:'error'});
      }
    })();
    return ()=>controller.abort();
  },[revision]);
  return <AdminEditor variant="drawer" lang={lang} light={light} title={title} onClose={onClose}
    description={t('累计统计销售链接带来的订单。曾足额核验按财务事实每单计一次，不受邮件发送结果影响；后续退款不抹除该历史事实。',
      'All-time orders from sales links. First full financial verification counts once per order, independently of email delivery. Later refunds do not erase this milestone.',
      'Total pesanan dari tautan penjualan. Verifikasi keuangan lunas pertama dihitung sekali per pesanan, terlepas dari pengiriman email. Pengembalian dana berikutnya tidak menghapus riwayat ini.')}
    footer={<AdminRefreshAction label={t('刷新','Refresh','Segarkan')} loading={report.state==='loading'} onClick={refresh}/>}>
    {report.state!=='loaded'?<AdminListState lang={lang} state={report.state} onRetry={refresh}/>:<>
      <p>{t('按最终成交入口分组，每笔订单／独立项目只计一次。已记录首次足额为服务端核款事实，不取决于 Meta 或通知发送结果；旧独立项目可能缺少该历史标记。净额保留超额实收并扣除退款，与课程成交金额分别计算。',
        'Grouped by closing entry, once per order or independent project. Recorded first full verification is a server-side financial fact, independent of Meta or notification delivery; older projects may lack this marker. Net receipts include overpayments and deduct refunds, separately from course sales value.',
        'Dikelompokkan menurut jalur transaksi, sekali per pesanan atau proyek mandiri. Pelunasan pertama tercatat adalah fakta verifikasi keuangan server, terlepas dari pengiriman Meta atau notifikasi; proyek lama mungkin belum memiliki penanda ini. Penerimaan neto mencakup kelebihan bayar dan mengurangi pengembalian, terpisah dari nilai penjualan kursus.')}</p>
      <AdminListTable label={t('成交路径对账','Closing-path reconciliation','Rekonsiliasi jalur transaksi')} headers={[
        t('成交入口','Closing entry','Jalur transaksi'),{label:t('订单／项目','Orders / projects','Pesanan / proyek'),numeric:true},
        {label:t('已记录首次足额','Recorded first full','Pelunasan pertama tercatat'),numeric:true},
        {label:t('当前足额','Currently fully paid','Saat ini lunas'),numeric:true},{label:t('首次成交金额','First sale value','Nilai penjualan pertama'),numeric:true},
        {label:t('实收净额','Net receipts','Penerimaan neto'),numeric:true},{label:t('有来源声明','With source evidence','Dengan bukti sumber'),numeric:true},
      ]}>
        {report.paths.map(row=>{const labels:Record<string,[string,string,string]>={
          sales_link:['销售链接自助','Sales-link self-service','Mandiri dari tautan sales'],crm_confirmation:['CRM 客户确认','CRM customer confirmation','Konfirmasi pelanggan CRM'],
          staff_order:['后台建单','Staff-created order','Pesanan dibuat staf'],ai_chat:['AI Chat 自助入口','AI Chat self-service entry','Jalur mandiri AI Chat'],
          whatsapp_return:['WhatsApp 回站','WhatsApp return','Kembali dari WhatsApp'],consultation_reference:['咨询码入口','Consultation-code entry','Jalur kode konsultasi'],
          website_self:['官网自助','Website self-service','Mandiri di situs'],independent_project:['独立收款项目','Independent collection project','Proyek penerimaan mandiri'],unknown:['入口未记录','Entry unrecorded','Jalur belum tercatat'],
        };return <tr key={row.path}><td>{t(...(labels[row.path]??labels.unknown))}</td>
          {[row.records,row.firstFull,row.currentlyFull].map((n,i)=><td className="crm-list-number" key={i}>{Number(n).toLocaleString(lang)}</td>)}
          <td className="crm-list-number">{formatCurrency(row.firstFullValue,lang)}</td><td className="crm-list-number">{formatCurrency(row.net,lang)}</td>
          <td className="crm-list-number">{row.withSource} / {row.records}</td></tr>;})}
      </AdminListTable>
      {!report.paths.length&&<AdminListState lang={lang} state="empty"/>}
      <p>{t('WhatsApp 回站不推断由 AI 还是销售推荐。来源声明不等于已核实广告归因；本表不计算绩效或佣金。','A WhatsApp return does not imply AI or sales recommendation. Reported source is not confirmed ad attribution. This report assigns no performance credit or commission.','Kembali dari WhatsApp tidak menyimpulkan rekomendasi AI atau sales. Sumber yang dilaporkan bukan atribusi iklan terkonfirmasi. Laporan ini tidak membagi kredit kinerja atau komisi.')}</p>
      <AdminDisclosure heading={t('专属销售链接明细','Dedicated sales-link breakdown','Rincian tautan sales khusus')} density="compact">
        {report.rows.length===0?<AdminListState lang={lang} state="empty"/>:<AdminListTable label={title} headers={[
          t('协助销售','Assisting salesperson','Staf penjualan pendamping'),{label:t('报名订单','Enrollment orders','Pesanan pendaftaran'),numeric:true},
          {label:t('曾足额核验','Ever fully verified','Pernah diverifikasi lunas'),numeric:true},
        ]}>{report.rows.map(row=><tr key={row.employeeId}><td>{row.displayName}</td><td className="crm-list-number">{row.applications.toLocaleString(lang)}</td><td className="crm-list-number">{row.fullyPaid.toLocaleString(lang)}</td></tr>)}</AdminListTable>}
      </AdminDisclosure>
    </>}
  </AdminEditor>;
}
