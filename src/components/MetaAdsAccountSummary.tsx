import {AdminFormSummary} from './AdminFormLayout';
import {formatCrmEventTime} from '../utils/crmOperatingTime';
import type {CrmLanguage} from '../utils/crmLanguage';
import type {MetaAdsAccount} from '../utils/metaAdsIntegration';

export function MetaAdsAccountSummary({account,lang}:{account?:MetaAdsAccount;lang:CrmLanguage}){
  const t=(en:string,id:string,zh:string)=>lang==='zh'?zh:lang==='id'?id:en;
  if(!account)return null;
  return <AdminFormSummary fields={[
    [t('Ad account','Akun iklan','广告账户'),account.name],
    [t('Account ID','ID akun','账户 ID'),account.accountId],
    [t('Currency','Mata uang','币种'),account.currency],
    [t('Account timezone','Zona waktu akun','广告账户时区'),account.timezone],
    [t('Last verified','Terakhir diverifikasi','上次核验'),formatCrmEventTime(account.verifiedAt)],
    [t('Token expiry (entered by administrator)','Token kedaluwarsa (diisi administrator)','Token 到期时间（管理员填写）'),
      account.expiresAt?formatCrmEventTime(account.expiresAt):t('Unknown','Belum diketahui','未知')],
  ]}/>;
}
