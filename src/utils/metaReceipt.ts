import type {CrmLanguage} from './crmLanguage';
import {metaDiagnosticLabel} from './metaDiagnosticLabels';

export type MetaReceiptDiagnostic={
  eventsReceived:number|null;
  warning:'test_event_session_mismatch'|'provider_warning'|null;
  warningCount:number;
  codes:number[];
  errorSubcode?:number;
  traceId?:string;
};

/** Values are server-sanitized diagnostics, never provider messages or matching data. */
export function metaReceiptFields(receipt:MetaReceiptDiagnostic,lang:CrmLanguage):readonly (readonly [string,string,'wide'?])[]{
  const t=(en:string,id:string,zh:string)=>lang==='zh'?zh:lang==='id'?id:en;
  return [
    [t('Meta response','Respons Meta','Meta 回执提示'),receipt.warning?metaDiagnosticLabel(receipt.warning,lang):
      t('No warning returned; Processed still needs checking in Meta.','Tidak ada peringatan; status Processed tetap perlu diperiksa di Meta.','未返回提示；Processed 仍需在 Meta 页面核对。'),'wide'],
    ...(receipt.warningCount?[[t('Notice count','Jumlah pemberitahuan','提示数量'),String(receipt.warningCount)] as const]:[]),
    ...(receipt.codes.length?[[t('Meta notice / error codes','Kode pemberitahuan / kesalahan Meta','Meta 提示／错误码'),receipt.codes.join(', ')] as const]:[]),
    ...(receipt.traceId?[[t('Meta trace ID','ID pelacakan Meta','Meta 追踪编号'),receipt.traceId] as const]:[]),
  ];
}
