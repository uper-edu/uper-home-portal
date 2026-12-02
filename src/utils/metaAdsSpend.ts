export const metaSpendSlots=['06:10','12:10','18:10','23:10'] as const;
export type MetaSpendAd={campaignId:string;campaignName:string;adsetId:string;adsetName:string;adId:string;adName:string;amount:number};
export type MetaSpendDay={date:string;currency:string;accountId:string;accountName:string;extractedAt:string;total:number;ads:MetaSpendAd[];digest:string};
export type MetaSyncSettings={revision:number;enabled:boolean};
export type MetaSyncStatus={accountId?:string;runId?:string;state?:'running'|'success'|'failed';lastSlot?:string;
  attemptedAt?:string;lastSuccessAt?:string;from?:string;through?:string;changedDays?:number;error?:string};
export type MetaSpendDashboard={from:string;to:string;settings:MetaSyncSettings;status:MetaSyncStatus;days:MetaSpendDay[]};
export type MetaSpendLevel='campaign'|'adset'|'ad';
const credentialFailures=new Set(['credential_missing','credential_expired','credential_changed','token_rejected','permission_denied']);
/** A credential failure recorded before the current token was saved no longer describes the account. */
export function staleMetaSyncFailure(status:MetaSyncStatus|undefined,credentialSavedAt:string|null|undefined){
  if(!status?.error||!credentialFailures.has(status.error)||!credentialSavedAt)return false;
  const saved=Date.parse(credentialSavedAt),attempted=Date.parse(status.attemptedAt??'');
  return Number.isFinite(saved)&&(!Number.isFinite(attempted)||saved>attempted);
}
export function metaSyncFailureLabel(code:string,lang:'en'|'id'|'zh'){
  const labels:Record<string,readonly [string,string,string]>={
    credential_missing:['Verify and save a Meta token first.','Verifikasi dan simpan token Meta terlebih dahulu.','请先核验并保存 Meta Token。'],
    credential_expired:['The entered token expiry has passed.','Waktu kedaluwarsa token telah terlewati.','已超过填写的 Token 到期时间。'],
    credential_changed:['The credential changed during sync. Run again with the current credential.','Kredensial berubah saat sinkronisasi. Jalankan ulang dengan kredensial saat ini.','同步期间凭证已变更，请使用当前凭证重新同步。'],
    permission_denied:['Meta denied report access. Check ads_read and account access.','Meta menolak akses laporan. Periksa ads_read dan akses akun.','Meta 拒绝报表读取，请核对 ads_read 和账户权限。'],
    token_rejected:['Meta rejected the token. Verify a valid token.','Meta menolak token. Verifikasi token yang valid.','Meta 拒绝 Token，请重新核验有效凭证。'],
    rate_limited:['Meta rate limit reached. Retry later.','Batas permintaan Meta tercapai. Coba lagi nanti.','Meta 请求频率受限，请稍后再试。'],
    account_timezone:['The ad account reporting timezone must be WIB.','Zona waktu laporan akun iklan harus WIB.','广告账户报表时区须为 WIB，当前数据未导入。'],
    report_mismatch:['Ad hierarchy and account totals differ. Reports were not replaced.','Total hierarki iklan dan akun berbeda. Laporan tidak diganti.','广告层级或账户总额不一致，未替换已存报表。'],
    sync_disabled:['Scheduled sync was paused. Reports were not replaced.','Sinkronisasi terjadwal dijeda. Laporan tidak diganti.','定时同步已暂停，未替换已存报表。'],
  };
  return (labels[code]??['Sync could not complete. Saved reports are retained.','Sinkronisasi belum selesai. Laporan tersimpan dipertahankan.','同步未能完成，已保存报表保持不变。'])[lang==='zh'?2:lang==='id'?1:0];
}
export function groupMetaSpend(days:MetaSpendDay[],level:MetaSpendLevel){
  return days.flatMap(day=>{
    const rows=new Map<string,MetaSpendAd>();
    for(const ad of day.ads){
      const key=JSON.stringify([ad.campaignId,level==='campaign'?'':ad.adsetId,level==='ad'?ad.adId:'']);
      const row=rows.get(key)??{...ad,amount:0};
      const amount=row.amount+ad.amount;
      if(!Number.isSafeInteger(amount))throw Error('Meta spend exceeds supported precision');
      rows.set(key,{...row,amount});
    }
    return [...rows.values()].map(row=>({...row,date:day.date,currency:day.currency,accountId:day.accountId}));
  }).sort((a,b)=>b.date.localeCompare(a.date)||b.amount-a.amount||a.adId.localeCompare(b.adId));
}
