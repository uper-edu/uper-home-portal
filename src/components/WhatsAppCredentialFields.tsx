import {AdminField} from './AdminForm';
import {AdminFormSection} from './AdminFormLayout';
import type {CrmLanguage} from '../utils/crmLanguage';

export function WhatsAppCredentialFields({lang,values,retaining,busy,onChange,webhook=false}:{
  webhook?:boolean;
  lang:CrmLanguage;values:Record<string,string>;retaining:boolean;busy:boolean;
  onChange:(field:string,value:string)=>void;
}){
  const t=(en:string,id:string,zh:string)=>lang==='zh'?zh:lang==='id'?id:en;
  const field=(name:string,label:string)=><AdminField key={name} required={!retaining}>{label}
    <input className="admin-text-input" type="password" autoComplete="new-password" spellCheck={false}
      required={!retaining} maxLength={4096} value={values[name]??''} disabled={busy}
      placeholder={retaining?t('Saved · leave blank to keep','Tersimpan · kosongkan agar tetap','已保存，留空不更换'):undefined}
      onChange={event=>onChange(name,event.target.value)}/>
  </AdminField>;
  if(webhook)return <AdminField required>Webhook Verify Token
    <input className="admin-text-input" type="password" autoComplete="new-password" spellCheck={false}
      required minLength={20} maxLength={4096} value={values.verifyToken??''} disabled={busy}
      onChange={event=>onChange('verifyToken',event.target.value)}/>
    <small>{t('Use at least 20 characters. Enter the same token in Meta when verifying the callback URL.',
      'Gunakan minimal 20 karakter. Masukkan token yang sama di Meta saat memverifikasi URL callback.',
      '至少 20 个字符。在 Meta 验证回调地址时，请填写相同的值。')}</small>
  </AdminField>;
  return <>
    {retaining&&<p>{t('Enter only the credentials you want to replace. Blank fields keep their saved values.',
      'Isi hanya kredensial yang ingin diganti. Kolom kosong mempertahankan nilai tersimpan.',
      '只填写需要更换的项；留空保留已保存值。')}</p>}
    <AdminFormSection variant="subgroup" title={t('Messaging access','Akses pesan','消息收发')}
      description={t('Authorizes CRM access to the WhatsApp account.',
        'Mengizinkan CRM mengakses akun WhatsApp.','授权 CRM 访问 WhatsApp 账号。')}>
      {field('accessToken','WhatsApp Access Token')}
    </AdminFormSection>
    <AdminFormSection variant="subgroup" title={t('Message signatures','Tanda tangan pesan','消息签名')}
      description={t('App Secret validates incoming messages.','App Secret memvalidasi pesan masuk.','App Secret 用于校验收到的消息签名。')}>
      {field('appSecret','Meta App Secret')}
    </AdminFormSection>
  </>;
}
