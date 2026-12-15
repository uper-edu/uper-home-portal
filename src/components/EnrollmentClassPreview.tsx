import {EnrollmentClassName} from './EnrollmentClassName';
import {EnrollmentTeacherLabel} from './EnrollmentTeacherLabel';
import {EnrollmentDetailFields,EnrollmentPriceSaving,EnrollmentStatusBadge} from './EnrollmentRecordLayout';
import {Link} from 'react-router-dom';
import type {MouseEventHandler} from 'react';
import {ChevronRight} from 'lucide-react';
import {formatCurrency} from '../utils/currency';
import {enrollmentDateFormatter,enrollmentTimeZoneLabel} from '../utils/enrollmentDateFormat';
import {enrollmentCopy,enrollmentClassSizeText,enrollmentClassTitle,enrollmentInstant,enrollmentScheduleLabel,enrollmentTeacherLabel,enrollmentWeeklyScheduleGroups,type PublicEnrollmentClass} from '../utils/enrollmentCatalog';

type Language='zh'|'en'|'id';
type EnrollmentCardRow=Pick<PublicEnrollmentClass,'level'|'format'|'period'|'batchNumber'|'teacherType'|
  'firstLesson'|'timeZone'|'minutes'|'weeklySchedule'|'schedule'|'opened'|'price'|'availability'> &
  Partial<Pick<PublicEnrollmentClass,'sessions'|'standardPrice'|'learningOutcomes'|'material'|'resources'|'teacher'|'classSize'|'formerBlcu'>>;

export function ChatClassSchedule({row,language,withZone=false}:{
  row:Pick<EnrollmentCardRow,'weeklySchedule'|'schedule'|'minutes'|'timeZone'>;language:Language;withZone?:boolean;
}){
  const groups=enrollmentWeeklyScheduleGroups(row.weeklySchedule,row.minutes,language);
  if(!groups.length)return <span>{row.schedule}</span>;
  return <span className="chat-schedule-groups">{groups.map(({days,time},i)=><span key={time}>
    {days} <span className="chat-value">{time}{withZone&&i===groups.length-1?' '+enrollmentTimeZoneLabel(row.timeZone):''}</span>
  </span>)}</span>;
}

export function EnrollmentClassPreview({row,language,titleLink,actionLink,showDetails=false,detail=false,priceInActions=false,intakeStatus,availabilitySnapshot=false,onNavigate,navigationState,chatPresentation=false,chatPrimaryAction=false,showFacultyBackground=false}:{
  row:EnrollmentCardRow;language:Language;titleLink?:string;actionLink?:string;showDetails?:boolean;detail?:boolean;priceInActions?:boolean;intakeStatus?:'checking'|'paused'|'unverified';
  availabilitySnapshot?:boolean;onNavigate?:MouseEventHandler<HTMLAnchorElement>;navigationState?:unknown;chatPresentation?:boolean;chatPrimaryAction?:boolean;
  showFacultyBackground?:boolean;
}){
 const t=(zh:string,en:string,id:string)=>enrollmentCopy(language,[zh,en,id]);
 const dateValue=enrollmentInstant(row.firstLesson,row.timeZone);
 const size=enrollmentClassSizeText(row.classSize,language);
 const periods=row.sessions&&row.sessions>0?row.sessions:undefined;
 const title=enrollmentClassTitle(row,language);
 const titleContent=<EnrollmentClassName title={title}/>;
 const primaryLink=chatPresentation?actionLink??titleLink:titleLink;
 const primaryLabel=chatPresentation&&actionLink
   ? row.availability==='full'?t('加入候补','Join waitlist','Daftar tunggu'):t('申请这个班','Apply for this class','Daftar kelas ini')
   : t('查看班次','View class','Lihat kelas');
 const availability=!intakeStatus&&row.availability&&({
   full:t('满班','Full','Penuh'),limited:t('空位紧张','Limited seats','Kursi terbatas'),available:t('有空位','Seats available','Kursi tersedia'),
 })[row.availability];
 const availableText=availability&&((availabilitySnapshot?t('查询时','When checked: ','Saat diperiksa: '):'')+availability);
 const checkingIntake=!!row.price&&(intakeStatus==='checking'||intakeStatus==='unverified');
 const status=!row.price||intakeStatus==='paused'?t('暂不可申请','Applications unavailable','Pendaftaran belum tersedia'):
   intakeStatus==='unverified'?t('报名状态待确认','Application status unconfirmed','Status pendaftaran belum terkonfirmasi'):
   checkingIntake?t('正在确认报名状态','Checking application status','Memeriksa status pendaftaran'):
   row.opened?t('已成班','Confirmed','Dikonfirmasi'):t('报名中','Open for applications','Pendaftaran dibuka');
 const state=checkingIntake?'pending':(chatPresentation&&intakeStatus==='paused')||(!intakeStatus&&row.availability==='full')
   ? 'full' : row.opened||(chatPresentation&&row.availability==='available')?'confirmed':'pending';
 const teacher=enrollmentTeacherLabel(row.teacherType,language);
 const teacherBadge=row.teacherType==='foreign'&&<EnrollmentTeacherLabel teacherType={row.teacherType} language={language} label={teacher}/>;
 const background=row.formerBlcu&&showFacultyBackground?t('北语前教师','Former BLCU instructor','Mantan Pengajar BLCU'):undefined;
 const publicStatus=row.price&&availableText||status;
 const publicTone=row.price&&availableText
   ? row.availability==='available'?'confirmed':row.availability==='limited'?'pending':'full'
   : checkingIntake?'progress':!row.price||intakeStatus==='paused'?'full':state;
 const duration=t('每节 '+row.minutes+' 分钟',row.minutes+' min each',row.minutes+' menit per jam pelajaran');
 const lessonCount=periods?t(periods+' 节',periods+' periods',periods+' jam pelajaran'):undefined;
 const schedule=enrollmentScheduleLabel(row,language);
 if(detail){
   const statusAtSize=Boolean(size&&row.price&&availableText);
   const badge=<EnrollmentStatusBadge status={publicStatus} tone={publicTone}/>;
   const teacherName=row.teacher?.trim();
   return <div className="enrollment-class-detail">
     <header className="enrollment-detail-heading">
       <div className="enrollment-card-identity">
         <h2 className="enrollment-class-heading">{titleContent}</h2>
         {teacherBadge}
       </div>
       {!statusAtSize&&badge}
     </header>
     <section className="enrollment-detail-section">
       <h3 className="enrollment-record-section-title">{t('班次信息','Class information','Informasi kelas')}</h3>
       <EnrollmentDetailFields fields={[
         [t('授课教师','Teacher','Pengajar'),teacherName||t('待确认','To be confirmed','Belum dikonfirmasi')],
         ...(showFacultyBackground&&row.formerBlcu?[[t('教师背景','Background','Latar belakang'),
           t('曾任北京语言大学教师','Former BLCU instructor','Pernah mengajar di BLCU')] as [string,string]]:[]),
         [t('每周课表','Weekly schedule','Jadwal mingguan'),schedule],
         [t('首课时间','First class','Pertemuan pertama'),dateValue
           ? <time dateTime={dateValue.toISOString()}>{enrollmentDateFormatter(language,'dateTime',row.timeZone).format(dateValue)} {enrollmentTimeZoneLabel(row.timeZone)}</time>
           : t('待确认','To be confirmed','Belum dikonfirmasi')],
         [t('开班状态','Class opening','Status pembukaan kelas'),row.opened?t('已确认开班','Confirmed','Dikonfirmasi'):undefined],
         [t('班级规模','Class size','Ukuran kelas'),size,statusAtSize&&badge],
         [t('课时安排','Lesson duration','Durasi pelajaran'),[lessonCount,duration].filter(Boolean).join(' · ')],
         [t('每节价格','Approx. per period','Perkiraan per jam pelajaran'),row.price>0&&!!periods&&formatCurrency(Math.round(row.price/periods),language)],
       ]}/>
     </section>
     {!priceInActions&&<section className="enrollment-detail-section">
       <h3 className="enrollment-record-section-title">{t('课程费用','Tuition','Biaya kursus')}</h3>
       <EnrollmentDetailFields fields={[
         [t('课程总价','Total tuition','Total biaya'),row.price>0
           ? <span className="enrollment-main-amount">{formatCurrency(row.price,language)}</span>
           : t('报价待确认','Quote pending','Harga belum dikonfirmasi')],
         [t('标准价','Standard price','Harga standar'),!!row.standardPrice&&row.standardPrice>row.price&&<del>{formatCurrency(row.standardPrice,language)}</del>],
       ]}/>
     </section>}
   </div>;
 }
 const headingContent=<>
   <div className="enrollment-card-identity">
     <h2>{titleContent}</h2>
     {background?<span className="enrollment-faculty-badges">
       {teacherBadge}
       <span className="rounded-md bg-primary-50 px-2 py-1 text-xs font-semibold text-primary-800">{background}</span>
     </span>:teacherBadge}
   </div>
   {titleLink&&!chatPresentation&&<ChevronRight size={15} aria-hidden="true"/>}
 </>;
 const saving=!!row.standardPrice&&row.price>0&&row.standardPrice>row.price&&<div className="enrollment-class-saving">
   <del className="enrollment-reference-price"><span className="sr-only">{t('标准价','Standard price','Harga standar')} </span>{formatCurrency(row.standardPrice,language)}</del>
   <EnrollmentPriceSaving amount={row.price} standardPrice={row.standardPrice} language={language}/>
 </div>;
 return <article className={`enrollment-class-card${chatPresentation?' enrollment-class-card--chat':''}`}>
   {titleLink?<Link className="enrollment-card-heading" to={titleLink} state={navigationState} onClick={onNavigate}>{headingContent}</Link>
     :<div className="enrollment-card-heading">{headingContent}</div>}
   <p className="enrollment-schedule">{schedule}</p>
   <p>{[lessonCount,duration].filter(Boolean).join(' · ')}</p>
   <div className="enrollment-catalog-facts"><p>{size}</p><span className="enrollment-status" data-state={publicTone}>{publicStatus}</span></div>
   <div className="enrollment-class-bottom">
     <div className="enrollment-prices"><strong>{row.price>0?formatCurrency(row.price,language):t('报价待确认','Quote pending','Harga belum dikonfirmasi')}</strong>{!chatPresentation&&saving}</div>
     {primaryLink&&<Link className={chatPresentation?`chat-enrollment-next${chatPrimaryAction&&actionLink?' chat-enrollment-next--primary':''}`:'enrollment-primary'} to={primaryLink} state={navigationState} onClick={onNavigate}>{primaryLabel}</Link>}
   </div>
   {chatPresentation&&saving}
   {showDetails&&<section aria-label={t('课程介绍','Course details','Rincian kursus')}>
     {[[t('学习成果','Learning outcomes','Hasil belajar'),row.learningOutcomes],[t('内容与教材','Content and materials','Materi dan buku'),row.material],[t('练习资源','Practice resources','Sumber latihan'),row.resources],[t('授课教师','Teacher','Pengajar'),row.teacher?.trim()]].filter(([,value])=>value).map(([label,value])=><details key={label}><summary>{label}</summary><p>{value}</p></details>)}
   </section>}
 </article>;
}
