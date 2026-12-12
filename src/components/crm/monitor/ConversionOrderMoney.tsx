import {formatCurrency} from '../../../utils/currency';
import type {ConversionOrderAmounts,ConversionView} from '../../../utils/consultationConversion';
import type {CrmLanguage} from '../../../utils/crmLanguage';
import {word} from './monitorText';

export function ConversionOrderMoney({amounts,lang,view}:{
  amounts:ConversionOrderAmounts;lang:CrmLanguage;view:ConversionView;
}){
  return <>
    {amounts.afterWindow&&<>
      <dt>{word(lang,['关联订单','Linked order','Pesanan terkait'])}</dt>
      <dd>{word(lang,['7天后建单','Created after 7 days','Dibuat setelah 7 hari'])}</dd>
    </>}
    <dt>{word(lang,view==='seven'?['当前订单应付','Current order amount','Jumlah pesanan saat ini']:
      ['订单应付','Order amount','Jumlah pesanan'])}</dt><dd>{formatCurrency(amounts.due,lang)}</dd>
    <dt>{word(lang,view==='seven'?['当前已核验实收','Current verified receipts','Dana terverifikasi saat ini']:
      ['已核验实收','Verified receipts','Dana terverifikasi'])}</dt><dd>{formatCurrency(amounts.received,lang)}</dd>
  </>;
}
