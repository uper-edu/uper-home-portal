import type {WhatsAppLanguage} from './whatsappInteractive';

const actions = {
  '/enrollment': ['选班报名','Choose a class','Pilih kelas'],
  '/enrollment/mine': ['查看我的报名','My registrations','Pendaftaran saya'],
  '/enrollment/interest': ['登记课程需求','Share preferences','Daftar minat'],
  '/hsk': ['查看 HSK 课程','HSK courses','Kursus HSK'],
  '/chat': ['官网咨询','Website chat','Chat situs'],
  '/faq': ['常见问题','View FAQ','Lihat FAQ'],
  '/enrollment/payment': ['继续缴费','Continue payment','Lanjut bayar'],
};

export function learnerAction(path:string,language:WhatsAppLanguage){
  const key=path.split('?')[0];
  if(!Object.hasOwn(actions,key))return;
  const label=actions[key as keyof typeof actions][language==='zh'?0:language==='en'?1:2];
  const text={zh:`请点击下方按钮：${label}。`,en:`Tap the button below: ${label}.`,id:`Silakan ketuk tombol di bawah ini: ${label}.`}[language];
  return {label,text};
}

export function paymentPath(order:{id:string;balance:boolean}){
  const query=new URLSearchParams({order:order.id});
  if(order.balance)query.set('proof','balance');
  return '/enrollment/payment?'+query;
}
