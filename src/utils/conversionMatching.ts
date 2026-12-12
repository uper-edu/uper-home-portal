/** Matching evidence belongs to a contact, not to a student, a source link or an employee. */
export type ConversionContact = Record<string,string>;
const hashPattern=/^[a-f0-9]{64}$/;
export function sameConversionContact(current:ConversionContact,previous:ConversionContact){
  const common=['em','ph'].filter(key=>hashPattern.test(current[key]??'')&&hashPattern.test(previous[key]??''));
  return common.length>0&&common.every(key=>current[key]===previous[key]);
}
export function usableMetaIdentifier(value:unknown,kind:'fbp'|'fbc',now=Date.now()):value is string{
  if(typeof value!=='string'||!(kind==='fbp'?/^fb\.\d\.\d{13}\.\d{1,30}$/:/^fb\.\d\.\d{13}\.[A-Za-z0-9_-]{1,500}$/).test(value))return false;
  const created=Number(value.split('.')[2]);return created<=now+60000&&now-created<=90*86400000;
}
/** A matching email cannot override a conflicting phone (and conversely). */
export function inheritConversionBrowser(current:ConversionContact,previous:ConversionContact,now=Date.now()){
  if(!sameConversionContact(current,previous))return false;
  let inherited=false;
  for(const key of ['fbc','fbp'] as const)if(!usableMetaIdentifier(current[key],key,now)&&usableMetaIdentifier(previous[key],key,now)){
    current[key]=previous[key];inherited=true;
  }
  return inherited;
}
export function freshConversionMatching(value:ConversionContact,now=Date.now(),retentionMs=180*86400000){
  const captured=Date.parse(value.capturedAt??'');
  return Number.isFinite(captured)&&captured<=now+60000&&now-captured<retentionMs;
}
