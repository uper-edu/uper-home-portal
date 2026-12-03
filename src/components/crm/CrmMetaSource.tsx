import type {CrmLanguage} from '../../utils/crmLanguage';
import type {MetaSource} from '../../utils/metaConversions';
import {AdminDisclosure} from '../admin/AdminDisclosure';
import {AdminStatus} from '../AdminStatus';

export function CrmMetaSource({source,lang}:{source?:{first:MetaSource|null;last:MetaSource|null};lang:CrmLanguage}){
  if(!source?.first&&!source?.last)return null;
  const t=(en:string,id:string,zh:string)=>lang==='zh'?zh:lang==='id'?id:en;
  return <AdminDisclosure heading={t('Advertising source evidence','Bukti sumber iklan','广告来源证据')}>
    <p>{t('Link parameters are source claims, verified only against imported ad reports. CRM Campaign and Link associations remain separate.','Parameter tautan adalah pernyataan sumber, diverifikasi hanya dengan laporan iklan yang diimpor. Hubungan Campaign dan Link CRM tetap terpisah.','链接参数属于来源声明，仅与已导入广告报表匹配后标为已核实。CRM Campaign 与 Link 关联单独保留。')}</p>
    {(['first','last'] as const).map(key=>{const item=source[key];if(!item)return null;return <section key={key}>
      <h4>{key==='first'?t('First source','Sumber pertama','首次来源'):t('Latest source','Sumber terakhir','最近来源')}</h4>
      <AdminStatus tone={item.status==='conflict'?'warning':item.status==='verified'?'success':'neutral'}>{item.status==='verified'?t('Verified against ads','Terverifikasi dengan iklan','已与广告核实'):item.status==='conflict'?t('Conflicting parameters','Parameter bertentangan','参数冲突'):t('Reported, unverified','Dilaporkan, belum diverifikasi','来源声明，未核实')}</AdminStatus>
      <dl className="crm-customer-facts">{Object.entries(item.parameters).map(([name,value])=><div key={name}><dt>{name}</dt><dd style={{overflowWrap:'anywhere'}}>{value}</dd></div>)}
        <div><dt>{t('Landing page','Halaman tujuan','落地页')}</dt><dd>{item.landingPath}</dd></div>
      </dl>
    </section>;})}
  </AdminDisclosure>;
}
