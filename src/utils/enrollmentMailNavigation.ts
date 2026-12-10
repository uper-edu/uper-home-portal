export const admissionsMailPath='/system?tab=mail&mailView=admissions';

export function systemMailView(value:string|null):'accounts'|'pool'|'admissions'|'brand' {
  return value==='pool'||value==='admissions'||value==='brand'?value:'accounts';
}
