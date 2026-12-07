import {AdminField} from './AdminForm';
import {AdminFormSection} from './AdminFormLayout';
import type {CrmLanguage} from '../utils/crmLanguage';

export function WhatsAppCredentialFields({lang,values,retaining,busy,onChange}:{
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
  return <>
    {retaining&&<p>{t('Enter only the credentials you want to replace. Blank fields keep their saved values.',
      'Isi hanya kredensial yang ingin diganti. Kolom kosong mempertahankan nilai tersimpan.',
      '只填写需要更换的项；留空保留已保存值。')}</p>}
    <AdminFormSection variant="subgroup" title={t('Messaging access','Akses pesan','消息收发')}
      description={t('Authorizes CRM access to the WhatsApp account.',
        'Mengizinkan CRM mengakses akun WhatsApp.','授权 CRM 访问 WhatsApp 账号。')}>
      {field('accessToken','WhatsApp Access Token')}
    </AdminFormSection>
    <AdminFormSection variant="subgroup" title={t('Webhook verification','Verifikasi webhook','回调验证')}
      description={t('App Secret verifies incoming messages. Keep the Verify Token consistent with Meta’s webhook configuration.',
        'App Secret memverifikasi pesan masuk. Verify Token harus sama dengan konfigurasi webhook di Meta.',
        'App Secret 校验收到的消息；Verify Token 须与 Meta 回调配置一致。')}>
      {field('appSecret','Meta App Secret')}
      {field('verifyToken','Webhook Verify Token')}
    </AdminFormSection>
  </>;
}
