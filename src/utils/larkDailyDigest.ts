import {summarizeSalesDaily,pageSalesDaily,type SalesDailyReport} from './salesDailyReport.ts';
import {salesProgressStages,progressLabel} from './crmSalesProgress.ts';
export type DailyDigestInput={jobId?:string;language:'zh'|'en'|'id';date?:string;timezone?:string;counts:unknown;filtered?:boolean;salesDaily?:SalesDailyReport;contentVersion?:number};
/** Existing query: customers created on the reporting date, grouped by current stage. */
export function dailyDigestPreview(input:DailyDigestInput){
 const t=(zh:string,en:string,id:string)=>({zh,en,id})[input.language];
 if(input.contentVersion===5&&input.salesDaily?.version===1){
  const r=input.salesDaily,base=dailyDigestPreview({...input,contentVersion:4});
  const removed=new Set([t('首次邮箱验证','First email verification','Verifikasi email pertama'),t('当前邮箱待验证联系人组','Unverified contacts now','Kontak belum terverifikasi saat ini')]);
  return {...base,rows:[...base.rows.filter(row=>!removed.has(row.label)),
   {label:t('报名待协助建单','Submitted, no order','Diajukan, belum ada pesanan'),value:String(r.backlog.booking?.count??'—')},
   ...(['waitlist','preferences','private'] as const).map((kind,i)=>({label:[t('候补提交','Waitlist submissions','Pengajuan daftar tunggu'),t('课程偏好提交','Course preference submissions','Pengajuan preferensi kursus'),t('一对一需求提交','One-to-one requests','Permintaan privat')][i],value:String(r.interests?.[kind]?.count??0)})),
  ],note:base.note+' '+t('邮箱未验证不阻断游客报名，验证码问题在CRM单独排查。','Unverified email does not block guest booking. Review code issues separately in CRM.','Email belum terverifikasi tidak menghalangi pendaftaran tamu. Periksa masalah kode secara terpisah di CRM.')};
 }
 if(input.contentVersion===4&&input.salesDaily?.version===1){
  const r=input.salesDaily;
  const metric=(label:string,key:keyof typeof r.progress)=>({label,value:String(r.progress[key]?.count??'—')});
  const pending=(label:string,key:keyof typeof r.backlog)=>({label,value:String(r.backlog[key]?.count??'—')});
  return {title:t('销售日报','Sales daily report','Laporan penjualan harian'),rows:[
   {label:t('运营日期','Operating date','Tanggal operasional'),value:r.from+' — '+r.to+' · '+r.timezone},
   metric(t('正式客户新增','New formal customers','Pelanggan resmi baru'),'customers'),metric(t('报名提交','Applications submitted','Pengajuan pendaftaran'),'submitted'),
   metric(t('首次邮箱验证','First email verification','Verifikasi email pertama'),'verified'),metric(t('新订单','New orders','Pesanan baru'),'orders'),
   metric(t('新付款凭证','New payment proofs','Bukti pembayaran baru'),'proofs'),metric(t('首次足额核验','First full verification','Verifikasi lunas pertama'),'paid'),
   pending(t('当前邮箱待验证联系人组','Unverified contacts now','Kontak belum terverifikasi saat ini'),'unverified'),pending(t('当前首次联系待处理','First contact pending now','Kontak pertama tertunda saat ini'),'firstContact'),
   pending(t('当前身份待核对','Identity review pending now','Tinjauan identitas tertunda saat ini'),'identity'),pending(t('当前待付款订单','Payable orders now','Pesanan terutang saat ini'),'payment'),
   pending(t('其中部分付款','Of these, partial payments','Di antaranya, pembayaran sebagian'),'partial'),pending(t('当前待核款转账组','Transfers awaiting verification now','Transfer menunggu verifikasi saat ini'),'finance'),
   {label:t('生成时刻（UTC）','Generated at (UTC)','Dibuat pada (UTC)'),value:r.asOf},
  ],note:t('发生量不是漏斗；积压可能重叠，不相加。以生成时快照为准，CRM显示当前授权范围。','Activity is not a funnel. Backlogs can overlap; do not sum them. This is the generation-time snapshot; CRM shows your currently authorized scope.','Aktivitas bukan corong. Antrean dapat tumpang tindih; jangan dijumlahkan. Ini posisi saat dibuat; CRM menampilkan cakupan izin saat ini.')+(input.filtered?' '+t('按原策略筛选。','Filtered by the existing rule.','Sesuai filter aturan yang ada.'):'')};
 }

 const rows:{label:string;value:string}[]=[];const counts=new Map<string,number>();
 let valid=Array.isArray(input.counts);
 if(valid)for(const row of input.counts as any[]){const n=Number(row?.count);if(row?.count===null||row?.count===undefined||row?.count===''||!Number.isSafeInteger(n)||n<0){valid=false;continue;}const stage=salesProgressStages.some(s=>s[0]===row?.stage)?row.stage:'other';counts.set(stage,(counts.get(stage)||0)+n);}
 if(input.date&&/^\d{4}-\d{2}-\d{2}$/.test(input.date))rows.push({label:t('统计日期','Reporting date','Tanggal laporan'),value:input.date+(input.timezone?' · '+input.timezone:'')});
 if(valid){rows.push({label:t('当日新增客户','New customers that day','Pelanggan baru hari tersebut'),value:String([...counts.values()].reduce((a,b)=>a+b,0))});
 for(const stage of [...salesProgressStages.map(s=>s[0]),'other'])if(counts.get(stage))rows.push({label:stage==='other'?t('阶段未明确','Stage unspecified','Tahap belum jelas'):progressLabel(stage,input.language),value:String(counts.get(stage))});}
 return {title:t('每日新增客户概况','Daily new customer overview','Ringkasan pelanggan baru harian'),rows,note:!valid?t('统计数据不完整，请在CRM核对','Incomplete statistics; check CRM','Statistik belum lengkap; periksa CRM'):input.filtered?t('按本通知规则筛选；阶段为汇总时状态，不代表当日阶段推进。','Filtered by this rule; stages reflect the summary time, not stage transitions that day.','Sesuai filter aturan; tahap saat ringkasan, bukan perpindahan tahap hari itu.'):t('仅统计当日新增客户；阶段为汇总时状态，不代表当日阶段推进。','Customers created that day only; stages reflect the summary time, not stage transitions that day.','Hanya pelanggan yang dibuat hari itu; tahap saat ringkasan, bukan perpindahan tahap hari itu.')};
}

/** Example content only; no records, identifiers or send operation. */
export function dailyDigestSample(language:DailyDigestInput['language']):DailyDigestInput{
 const at=Date.parse('2030-01-06T12:00:00+07:00'),start=Date.parse('2030-01-06T00:00:00+07:00');
 const r=pageSalesDaily(summarizeSalesDaily({customers:[],intents:[],pendingIntents:[],orders:[],proofs:[],contacts:[],finance:[]},start,at,at,true),'','');
 for(const [index,key] of (['customers','submitted','verified','orders','proofs','paid'] as const).entries())r.progress[key]!.count=[8,12,9,5,4,3][index];
 return {language,counts:[],contentVersion:5,salesDaily:r};
}
