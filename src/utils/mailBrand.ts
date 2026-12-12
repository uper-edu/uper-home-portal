export type MailLanguage='en'|'id'|'zh';
export type MailBrand={defaultLanguage:'en'|'id';websiteUrl:string;logoUrl:string};
export const mailBrandDefaults:MailBrand={defaultLanguage:'id',websiteUrl:'https://uperedu.com',logoUrl:'https://uperedu.com/uper-logo.png'};
export const mailLanguage=(value:unknown):MailLanguage|undefined=>value==='en'||value==='id'||value==='zh'?value:undefined;
export function emailLanguageChoice(input:{explicit?:unknown;saved?:unknown;context?:unknown;conversation?:unknown;fallback?:unknown;allowChinese?:boolean}){
 for(const [source,value] of [['explicit',input.explicit],['saved',input.saved],['context',input.context],['conversation',input.conversation]] as const){
  const language=mailLanguage(value);
  if(language&&(language!=='zh'||input.allowChinese&&(source==='explicit'||source==='saved')))return {language,source};
 }
 return {language:input.fallback==='en'?'en' as const:'id' as const,source:'default' as const};
}
export function validBrandUrl(value:unknown,root=false):value is string{
 if(typeof value!=='string'||value.length>500)return false;
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.hash&&(!root||url.pathname==='/'&&!url.search);}catch{return false;}
}
export function readMailBrand(value:unknown):MailBrand{
 const data=value&&typeof value==='object'?value as Partial<MailBrand>:{};
 return {defaultLanguage:data.defaultLanguage==='en'?'en':'id',websiteUrl:validBrandUrl(data.websiteUrl,true)?new URL(data.websiteUrl).origin:mailBrandDefaults.websiteUrl,
  logoUrl:validBrandUrl(data.logoUrl)?data.logoUrl:mailBrandDefaults.logoUrl};
}
export const emailEscape=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
type Action={label:string;url:string};
export type BrandEmailInput={subject:string;title?:string;intro:string;paragraphs?:string[];greeting?:string;code?:string;primary?:Action;secondary?:Action;
 language:MailLanguage;origin?:string;brand?:MailBrand;reason?:string;footerActions?:Action[];preheader?:string;highlight?:string[]};
/** One HTML/text layout for transactional, consultation, subscription and marketing mail.
 * All customer text is escaped. Only caller-validated URLs become links; no remote fetches.
 */
export function renderBrandEmail(input:BrandEmailInput){
 const {language,origin}=input,brand=readMailBrand(input.brand),escape=emailEscape;
 const t=(zh:string,en:string,id:string)=>language==='zh'?zh:language==='en'?en:id;
 const safe=(v:string)=>{try{const u=new URL(v);return (u.protocol==='https:'||origin&&u.origin===origin&&u.protocol==='http:')&&!u.username&&!u.password?u.toString():undefined;}catch{return undefined;}};
 const withLang=(url:string)=>{const u=new URL(url);u.searchParams.set('lang',language);return u.toString();};
 const site=brand.websiteUrl,app=origin;
 const footer=[{label:t('官网','Official website','Situs resmi'),url:withLang(site)},
  ...(app?[{label:t('查看课程','Browse courses','Lihat kelas'),url:withLang(app+'/enrollment')},
  {label:t('我的报名','My enrollments','Pendaftaran saya'),url:withLang(app+'/enrollment/mine')},
  {label:t('WhatsApp咨询','WhatsApp support','Konsultasi WhatsApp'),url:withLang(app+'/api/enrollment/support/whatsapp')}]:[])];
 const extras=[{label:t('隐私说明','Privacy','Privasi'),url:withLang(site+'/privacy')},...(input.footerActions??[])];
 const link=(action:Action,style='color:#536579;text-decoration:underline')=>safe(action.url)?`<a href="${escape(safe(action.url))}" style="${style}">${escape(action.label)}</a>`:escape(action.label);
 const brandName=t('中文与HSK课程','Chinese & HSK Courses','Kursus Mandarin & HSK');
 const primary=input.primary&&safe(input.primary.url)?input.primary:undefined;
 const secondary=input.secondary&&safe(input.secondary.url)?input.secondary:undefined;
 const paragraphs=input.paragraphs??[];
 const body=[input.greeting,input.intro,input.code,...paragraphs,primary?primary.label+' '+primary.url:'',secondary?secondary.label+' '+secondary.url:''].filter(Boolean);
 const footerText=[`UPER · ${brandName}`,site,...[...footer,...extras].map(a=>a.label+' '+a.url),input.reason].filter(Boolean);
 const text=[...body,...footerText].join('\n\n');
 const html=`<!doctype html><html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(input.subject)}</title></head><body style="margin:0;background:#f3f5f6;color:#172b3b;font:15px/1.75 Arial,Helvetica,sans-serif"><div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${escape(input.preheader??input.intro)}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#fff;border:1px solid #dce4e9;border-radius:8px"><tr><td style="padding:28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td width="44"><img src="${escape(brand.logoUrl)}" alt="UPER" width="34" height="51" style="display:block;width:34px;height:51px"></td><td style="padding-left:8px"><strong style="font-size:28px;line-height:1.2">UPER</strong><br><span style="font-size:11px;color:#536579">${escape(brandName)}</span></td><td align="right" style="font-size:12px">${link({label:new URL(site).hostname,url:site},'color:#087f77;text-decoration:underline')}</td></tr></table><div style="margin:24px 0;border-top:1px solid #e2e8eb"></div><h1 style="font-size:26px;line-height:1.35;margin:0 0 20px">${escape(input.title??input.subject.replace(/^UPER · /,''))}</h1>${input.greeting?`<p>${escape(input.greeting)}</p>`:''}<p>${escape(input.intro)}</p>${input.code?`<p style="font-size:30px;letter-spacing:5px;font-weight:bold">${escape(input.code)}</p>`:''}${paragraphs.map(p=>`<p${input.highlight?.includes(p)?' style="color:#8c3a13;background:#fff0e5;border:1px solid #c25a25;border-radius:5px;padding:8px"':''}>${escape(p).replace(/\n/g,'<br>')}</p>`).join('')}${primary?`<table role="presentation" width="100%"><tr><td align="center" bgcolor="#087f77" style="border-radius:6px">${link(primary,'display:block;padding:13px 20px;color:#fff;text-decoration:none;font-weight:bold')}</td></tr></table>`:''}${secondary?`<p>${link(secondary,'color:#087f77;text-decoration:underline')}</p>`:''}<p style="font-size:13px;margin:24px 0">${app?link({label:t('需要帮助？通过WhatsApp联系UPER','Need a hand? Contact UPER on WhatsApp','Perlu bantuan? Hubungi UPER melalui WhatsApp'),url:footer[3].url},'color:#087f77;text-decoration:underline'):''}</p><div data-email-footer="standard" style="border-top:1px solid #e2e8eb;padding-top:24px;font-size:12px;color:#536579;line-height:1.9"><strong style="font-size:13px;color:#172b3b">UPER · ${escape(brandName)}</strong><br>${escape(new URL(site).hostname)}<p>${footer.map(a=>link(a)).join(' &nbsp;·&nbsp; ')}</p><p>${extras.map(a=>link(a)).join(' &nbsp;·&nbsp; ')}</p>${input.reason?`<p>${escape(input.reason)}</p>`:''}</div></td></tr></table></td></tr></table></body></html>`;
 return {subject:input.subject,text,html,language};
}
