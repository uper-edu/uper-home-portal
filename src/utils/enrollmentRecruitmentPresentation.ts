import type {EnrollmentClassAdmin} from './enrollmentCatalog';

type Copy=readonly [string,string,string];
export const recruitmentCopy={
  open:['Enrollment open','Pendaftaran dibuka','招生中'],
  closed:['Enrollment closed','Pendaftaran ditutup','报名已截止'],
  paused:['Enrollment paused','Pendaftaran dijeda','暂停招生'],
  course_inactive:['Course inactive','Kursus nonaktif','课程已停用'],
  disabled:['Enrollment not open (global switch)','Pendaftaran belum dibuka (sakelar global)','报名未开放（总开关关闭）'],
  not_published:['Not enrolling','Tidak menerima pendaftaran','未招生'],
  unknown:['Unable to verify','Belum dapat diverifikasi','待核实'],
} satisfies Record<NonNullable<EnrollmentClassAdmin['recruitmentStatus']>,Copy>;

export function recruitmentStatus(row:EnrollmentClassAdmin,now:number){
  if(row.state!=='published')return 'not_published';
  if(!row.recruitmentStatus)return 'unknown';
  const deadline=Date.parse(row.recruitmentDeadline??'');
  return Number.isFinite(deadline)&&deadline<=now?'closed':row.recruitmentStatus;
}
export function recruitmentTone(status:ReturnType<typeof recruitmentStatus>){
  return status==='open'?'success':status==='closed'||status==='not_published'?'neutral':'warning';
}
export function compareRecruitmentDeadlines(a:string|null|undefined,b:string|null|undefined,descending=false){
  const first=Date.parse(a??''),second=Date.parse(b??'');
  if(!Number.isFinite(first))return Number.isFinite(second)?1:0;
  if(!Number.isFinite(second))return -1;
  return (first-second)*(descending?-1:1);
}
