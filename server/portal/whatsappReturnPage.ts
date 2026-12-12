import {UPER_LOGO_SRC} from '../../src/utils/brandAssets.ts';
/** No customer, token, query string or ad identifiers are rendered into this recovery page. */
export function whatsAppReturnPage(language:unknown,number:string|null){
 const index=language==='zh'?0:language==='id'?2:1,lang=index===0?'zh-CN':index===2?'id':'en';
 const t=(v:readonly string[])=>v[index];
 const title=t(['请回到原WhatsApp咨询','Continue your original WhatsApp enquiry','Lanjutkan konsultasi WhatsApp semula']);
 const description=t(['原咨询返回链接已失效或不完整。为避免把咨询拆成两个聊天窗口，没有自动切换号码。请回到WhatsApp原对话，或重新打开其中的报名链接。','The return link has expired or is incomplete. We have not switched numbers, so your enquiry stays in one chat. Return to your original WhatsApp conversation or reopen its enrollment link.','Tautan kembali sudah kedaluwarsa atau tidak lengkap. Nomor tidak dialihkan agar konsultasi tidak terpisah menjadi dua chat. Kembali ke percakapan WhatsApp semula atau buka lagi tautan pendaftarannya.']);
 const safe=number?.replace(/[^0-9]/g,'');
 const button=safe&&/^\d{6,20}$/.test(safe)?'<a href="https://wa.me/'+safe+'" rel="noreferrer">'+t(['打开API咨询号码','Open the API consultation number','Buka nomor konsultasi API'])+' · '+safe+'</a>':'';
 return '<!doctype html><html lang="'+lang+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+title+' | UPER</title><style>body{margin:0;background:#f5f7f8;color:#172b43;font:16px/1.7 system-ui,sans-serif}main{max-width:540px;margin:10vh auto;padding:32px;background:white;border:1px solid #d8e2e8;border-radius:16px}img{height:40px;width:auto}h1{font-size:24px;line-height:1.4;margin:28px 0 12px}p{color:#52647c}a{display:block;margin-top:20px;padding:12px 16px;text-align:center;border-radius:10px;background:#008579;color:white;text-decoration:none}@media(max-width:600px){main{margin:24px 16px;padding:24px}}</style></head><body><main><img src="'+UPER_LOGO_SRC+'" alt="UPER"><h1>'+title+'</h1><p>'+description+'</p>'+button+'</main></body></html>';
}
