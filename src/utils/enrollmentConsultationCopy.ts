import {enrollmentClassTitle,enrollmentCopy,enrollmentInstant,type EnrollmentClassIdentity} from './enrollmentCatalog';
import {enrollmentDateFormatter,enrollmentTimeZoneLabel,type EnrollmentClassTimeZone} from './enrollmentDateFormat';

type Language='zh'|'en'|'id';
type Context=
  | {kind:'link'}
  | {kind:'catalog'; filters:readonly string[]}
  | {kind:'class'; row:EnrollmentClassIdentity & {firstLesson:string;timeZone?:EnrollmentClassTimeZone}}
  | {kind:'chat'; followingUp:boolean};

export function enrollmentConsultationMessage(language:Language,context:Context) {
  const t=(copy:readonly [string,string,string])=>enrollmentCopy(language,copy);
  if(context.kind==='link')return t([
    '你好，我想了解 UPER 的中文课程，可以帮我看看怎么开始吗？',
    'Hello, I’d like to learn about UPER’s Mandarin courses. Could you help me get started?',
    'Halo, saya ingin tahu tentang kursus Mandarin UPER. Bisa bantu saya menentukan cara memulai?',
  ]);
  if(context.kind==='catalog'){
    const filters=context.filters.join(' · ');
    return filters?t([
      `你好，我想找符合这些条件的中文班：${filters}。请问有哪些班次可以报名？`,
      `Hello, I’m looking for a Mandarin class with these preferences: ${filters}. Which classes can I enroll in?`,
      `Halo, saya mencari kelas Mandarin dengan pilihan ini: ${filters}. Kelas mana yang masih bisa saya daftar?`,
    ]):t([
      '你好，我想了解近期有哪些中文班、上课时间和学费。',
      'Hello, I’d like to ask about upcoming Mandarin classes, schedules, and tuition.',
      'Halo, saya ingin tahu pilihan kelas Mandarin terdekat, jadwal, dan biayanya.',
    ]);
  }
  if(context.kind==='class'){
    const {row}=context;
    const title=enrollmentClassTitle(row,language);
    const firstLesson=enrollmentInstant(row.firstLesson,row.timeZone);
    const first=firstLesson&&`${enrollmentDateFormatter(language,'dateTime',row.timeZone).format(firstLesson)} ${enrollmentTimeZoneLabel(row.timeZone)}`;
    const classLabel=first?`${title} (${t(['首课','first class','kelas pertama'])} ${first})`:title;
    return t([
      `你好，我想咨询 ${classLabel}，想确认上课安排和报名方式。`,
      `Hello, I’d like to confirm the schedule and how to enroll for ${classLabel}.`,
      `Halo, saya ingin memastikan jadwal dan cara mendaftar untuk ${classLabel}.`,
    ]);
  }
  return context.followingUp?t([
    '你好，我刚和 UPER 的 AI 顾问聊过，想请人工顾问帮我确认怎么选班和报名。',
    'Hello, I’ve chatted with UPER’s AI advisor and would like a person to help me choose a class and enroll.',
    'Halo, saya sudah bertanya kepada AI UPER. Saya ingin bantuan konsultan untuk memilih kelas dan mendaftar.',
  ]):t([
    '你好，我想请顾问帮我选一门适合我的中文课。',
    'Hello, I’d like an advisor to help me choose a suitable Mandarin class.',
    'Halo, saya ingin bantuan konsultan untuk memilih kelas Mandarin yang cocok.',
  ]);
}
