import {readMailBrand,type MailBrand,emailLanguageChoice} from '../../src/utils/mailBrand.ts';
import type {ConsultationDb} from './consultationRecords.ts';
import {waEnvironment} from './whatsappSettings.ts';
export const mailBrandSettingsKey=()=> 'mail_brand:'+waEnvironment();
export async function readMailBrandSettings(db:ConsultationDb){
 const row=(await db.query('SELECT value FROM portal_settings WHERE id=:p1',[mailBrandSettingsKey()])).rows[0]?.value;
 return {revision:Number(row?.revision)||0,settings:readMailBrand(row?.settings)};
}
export async function resolveMailLanguage(db:ConsultationDb,input:Parameters<typeof emailLanguageChoice>[0]){
 const {settings}=await readMailBrandSettings(db);
 return emailLanguageChoice({...input,fallback:settings.defaultLanguage});
}
export async function recipientMailLanguage(db:ConsultationDb,recipient:string,input:Parameters<typeof emailLanguageChoice>[0]){
 const {settings:brand}=await readMailBrandSettings(db);
 const saved=(await db.query("SELECT data FROM consultation_subscriptions WHERE environment=:p1 AND recipient=:p2 AND confirmed_at IS NOT NULL ORDER BY updated_at DESC,id LIMIT 1",[waEnvironment(),recipient.trim().toLowerCase()])).rows[0]?.data;
 const preference=['explicit','saved'].includes(saved?.languageChoice?.source)?saved.language:undefined;
 return {brand,choice:emailLanguageChoice({...input,saved:preference??input.saved,fallback:brand.defaultLanguage})};
}
export type {MailBrand};
