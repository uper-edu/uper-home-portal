import {AdminStatus} from '../AdminStatus';
import {AdminDisclosure} from '../admin/AdminDisclosure';
import {enrollmentCopy} from '../../utils/enrollmentCatalog';
import {formatCrmEventTime} from '../../utils/crmOperatingTime';
import type {CrmLanguage} from '../../utils/crmLanguage';
import type {EnrollmentAssistedAttribution,AssistedAttributionSource,AssistedAttributionFacts} from '../../utils/enrollmentAssistedAttribution';

const labels={
  verified:['关联来源已核实','Linked source verified','Sumber terkait terverifikasi'],
  recorded:['已记录首次来源','Recorded first source','Sumber awal tercatat'],
  unknown:['来源未知','Unknown source','Sumber tidak diketahui'],
  conflicting:['来源冲突','Conflicting sources','Sumber bertentangan'],
  unverified:['来源待核实','Source unverified','Sumber belum terverifikasi'],
} as const satisfies Record<AssistedAttributionSource['status'],readonly [string,string,string]>;
const kinds={customer:['客户','Customer','Pelanggan'],demand:['需求','Request','Permintaan'],waitlist:['候补','Waitlist','Daftar tunggu']} as const;
const tone={verified:'success',recorded:'info',unknown:'warning',conflicting:'warning',unverified:'warning'} as const;

/** Read-only snapshot: rendering never resolves a source from the customer's current profile. */
export function CrmEnrollmentAttribution({snapshot,lang}:{snapshot?:EnrollmentAssistedAttribution;lang:CrmLanguage}){
  const t=(zh:string,en:string,id:string)=>enrollmentCopy(lang,[zh,en,id]);
  if(!snapshot)return <p className="crm-work-muted">{t('未记录来源快照（历史申请）。','No source snapshot recorded (historical application).','Snapshot sumber tidak tercatat (pengajuan lama).')}</p>;
  const describe=(source:AssistedAttributionFacts)=>[source.promotionName??source.promotionId,source.campaign??source.campaignId,source.source,source.medium].filter(Boolean).join(' · ');
  return <>
    <dl className="crm-opportunity-summary crm-aftercare-summary">
      <div><dt>{t('客户获客来源','Customer acquisition source','Sumber akuisisi pelanggan')}</dt><dd>
        <AdminStatus tone={tone[snapshot.acquisition.status]}>{enrollmentCopy(lang,labels[snapshot.acquisition.status])}</AdminStatus>
        {describe(snapshot.acquisition)&&<small>{describe(snapshot.acquisition)}</small>}
      </dd></div>
      <div><dt>{t('本次报名来源','Current enrollment source','Sumber pendaftaran saat ini')}</dt><dd>
        <AdminStatus tone={tone[snapshot.registration.status]}>{enrollmentCopy(lang,labels[snapshot.registration.status])}</AdminStatus>
        {describe(snapshot.registration)&&<small>{describe(snapshot.registration)}</small>}
      </dd></div>
      <div><dt>{t('协助销售','Assisting salesperson','Staf penjualan pendamping')}</dt><dd>{snapshot.assistedBy.displayName}</dd></div>
    </dl>
    <p className="crm-work-muted">{t('本次来源依据关联需求／候补记录，不代表广告带来成交。首次来源不替代本次来源；协助销售仅表示提交操作人。',
      'The current source is based on linked requests or waitlists; it does not establish advertising causation. First acquisition is separate. The assisting salesperson is the submitter.',
      'Sumber saat ini berdasarkan permintaan atau daftar tunggu terkait, bukan bukti iklan menyebabkan transaksi. Akuisisi awal terpisah. Staf pendamping adalah pengaju.')}</p>
    <AdminDisclosure density="compact" heading={t('查看归因依据','View attribution evidence','Lihat bukti atribusi')}>
      <p>{t('记录时间','Captured at','Waktu pencatatan')} · {formatCrmEventTime(snapshot.capturedAt).slice(0,16)}</p>
      <p>{t('提交操作人编号','Submitter ID','ID pengaju')} · {snapshot.assistedBy.employeeId}</p>
      <ul className="crm-enrollment-detail-list">{[snapshot.acquisition,snapshot.registration].flatMap((source,group)=>source.evidence.map(evidence=><li key={group+':'+evidence.kind+':'+evidence.id}>
        {enrollmentCopy(lang,kinds[evidence.kind])} · {evidence.id}
        {evidence.verified!==undefined&&<> · {enrollmentCopy(lang,labels[evidence.verified?'verified':'unverified'])}</>}
        {evidence.recordedAt&&<small>{formatCrmEventTime(evidence.recordedAt).slice(0,16)}</small>}
        {evidence.source&&describe(evidence.source)&&<small>{describe(evidence.source)}</small>}
        {evidence.source?.landingPath&&<small>{t('落地页','Landing page','Halaman tujuan')} · {evidence.source.landingPath}</small>}
        {evidence.source?.metaAds&&Object.entries(evidence.source.metaAds).map(([key,value])=><small key={key}>{key} · {value}</small>)}
        {evidence.consultationReference&&<small>{t('咨询关联编号','Consultation reference','Referensi konsultasi')} · {evidence.consultationReference}</small>}
      </li>))}</ul>
      {!snapshot.registration.evidence.length&&<p>{t('没有可关联的本次需求或候补来源。','No current request or waitlist source is linked.','Tidak ada sumber permintaan atau daftar tunggu saat ini yang terkait.')}</p>}
    </AdminDisclosure>
  </>;
}
