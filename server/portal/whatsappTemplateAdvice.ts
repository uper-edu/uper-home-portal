import {createHash} from 'node:crypto';

// Reviewed UPER Indonesian marketing bodies (2026-12-12). An updated template
// remains selectable but never inherits a previous content recommendation.
const reviewed:Record<string,string>={
  uper_trial_class_wakeup_id_01: '9ebfbc7ca466fb20e92fa0cbafd4ab4c369e61bb94be0c2d00f763000f86c658',
  customer_wake_up_call_02: '0a7202557867738b3bed3ce9e8cc3ea2930083659a8cf26b11251aec049fe17e',
  customer_wake_up_call_03: '4e34cb08d117214030f514afb4d0c63bfad432451baeba458caf168d04a1202c',
  customer_wake_up_call_04: '3c1772406f1e85e509b90c6ce971cf6572dd99564adfcba404fc5e0e15c390a8',
};
export function withTemplateAdviceVersion(row:any){
 const parts=row.data?.components;
 if(!Object.hasOwn(reviewed,row.name)||row.language!=='id'||row.status!=='APPROVED'||row.category!=='MARKETING')return row;
 const body=Array.isArray(parts)&&parts.length===1&&parts[0]?.type==='BODY'?parts[0].text:undefined;
 const adviceVerified=typeof body==='string'&&createHash('sha256').update(body.trim()).digest('hex')===reviewed[row.name];
 return {...row,adviceVerified};
}
