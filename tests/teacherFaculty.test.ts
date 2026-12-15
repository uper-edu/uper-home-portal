import test from 'node:test';
import {publicFacultyById} from '../server/portal/faculty.ts';
import assert from 'node:assert/strict';
import {assignedFaculty,classFaculty,listFacultyChoices,listFacultyDirectory,readFacultyFile,readFacultyProfile,readFacultyRateDetails,readFacultyRates,saveFacultyProfile,saveFacultyRates} from '../server/portal/faculty.ts';
import {quoteTeacherSettlement,readTeacherSettlements,saveTeacherSettlement} from '../server/portal/operationsDashboardTeacherSettlements.ts';
import {facultyEffectiveDate,facultyFields,facultyLanguages,facultyPresetTitles,facultyProfessionalTitleLimit,facultyRateOn,
  facultyTitleLabel,facultyTitleSelection,facultyTitleSuggestion,facultyTitles,withFacultyTitles,type FacultyTerm} from '../src/utils/crmFaculty.ts';
import {previewEnrollmentClassSchedule} from '../src/utils/enrollmentClassSchedule.ts';
import {summarizeTeacherSettlements,teacherSettlementLineAmount} from '../src/utils/crmTeacherSettlements.ts';

const start='2026-01-31';
const teacher='mock-faculty',second='mock-local';
const original=' 原文\n\n  Multilingual	';
const content=Object.fromEntries(facultyLanguages.map(lang=>[lang,{name:'模拟 '+lang,...Object.fromEntries(Object.keys(facultyFields).map(field=>[field,original+lang+field]))}]));
const profile={revision:0,category:'foreign',active:true,content};
const rate=(overrides:Partial<FacultyTerm>={}):FacultyTerm=>({
  contractStart:start,monthsAfterStart:0,currency:'CNY',kind:'lesson',amountMinor:12_345,note:original,...overrides
});
const example=(stage:Partial<FacultyTerm>={})=>({revision:0,source:original,terms:[rate(),rate({monthsAfterStart:3,amountMinor:20_000,...stage})]});
const fixtures=[
  {id:'mock-class',level:'HSK 1',format:'standard',teacher:'模拟 zh',teacher_id:teacher,minutes:45},
  {id:'mock-booking',level:'HSK 1',format:'one-on-one',teacher:'模拟 id',teacher_id:second,minutes:45},
];

function harness(){
  const map=new Map<string,unknown>(),audit:unknown[][]=[];
  const db={async query(sql:string,args:unknown[]){
    const key=String(args[0]),result=(rows:unknown[]=[])=>({rows:structuredClone(rows)});
    if(sql.includes('FROM enrollment_classes')||sql.includes('FROM enrollment_demands'))
      return result(fixtures.filter(row=>row.id===key));
    if(sql.includes('WHERE id IN'))
      return result((args[0] as string[]).filter(id=>map.has(id)).map(id=>({id,value:map.get(id)})));
    if(sql.includes(' WHERE id LIKE ')){
      const prefix=key.replaceAll('=_','_').slice(0,-1);
      return result([...map].filter(([id])=>id.startsWith(prefix)).map(([,value])=>({value})));
    }
    if(sql.startsWith('SELECT value'))return result(map.has(key)?[{value:map.get(key)}]:[]);
    if(sql.includes('ON DUPLICATE KEY UPDATE id=id')){
      if(!map.has(key))map.set(key,structuredClone(args[1]));
    }else if(sql.startsWith('INSERT INTO portal_settings')||sql.startsWith('UPDATE portal_settings'))map.set(key,structuredClone(args[1]));
    else if(sql.startsWith('DELETE FROM portal_settings'))map.delete(key);
    else if(sql.startsWith('INSERT INTO portal_audit'))audit.push(structuredClone(args));
    else throw Error('Unexpected SQL: '+sql);
    return result();
  }};
  return {db,audit};
}

test('public class faculty follows verified consent and active assignment, never internal resumes',async()=>{
  const {db}=harness();
  const visible=async(summary=false)=>(await publicFacultyById(db,[teacher,teacher,second],summary)).get(teacher);
  const teacherName='模拟 en (模拟 zh)';
  let saved=await saveFacultyProfile(db,teacher,profile,'admin');
  assert.deepEqual(await visible(),{teacher:teacherName});
  for(const status of ['unknown','none','verified','badge','bio','verified']){
    saved=await saveFacultyProfile(db,teacher,{...profile,revision:saved.revision,
      website:{status,years:status==='bio'?12:undefined,intro:{zh:'不能公开的自由文本'}}},'admin');
    const expected=['badge','bio'].includes(status);
    const summary=expected?{formerBlcu:true,teacher:teacherName}:{teacher:teacherName};
    const detail={...summary,...(status==='bio'?{teacherIntro:{
      zh:'模拟 zh老师是北京语言大学（BLCU）前教师，有12年汉语教学经验。',
      en:'模拟 en (模拟 zh) is a former instructor at Beijing Language and Culture University (BLCU) with 12 years of experience teaching Mandarin.',
      id:'模拟 en (模拟 zh) adalah mantan pengajar Beijing Language and Culture University (BLCU) dengan pengalaman 12 tahun mengajar bahasa Mandarin.',
    }}:{})};
    assert.deepEqual(await visible(true),summary);
    assert.deepEqual(await visible(),detail);
  }
  saved=await saveFacultyProfile(db,teacher,{...profile,revision:saved.revision,website:{status:'bio'}},'admin');
  assert.deepEqual(await visible(),{formerBlcu:true,teacher:teacherName});
  for(const years of [0,101,1.5]){
    await assert.rejects(saveFacultyProfile(db,teacher,{...saved,website:{status:'bio',years}},'admin'));
  }
  await assert.rejects(saveFacultyProfile(db,teacher,{...saved,website:{status:'invalid'}},'admin'));
  await saveFacultyProfile(db,second,{...profile,website:{status:'none'}},'admin');
  assert.deepEqual((await publicFacultyById(db,[second],false)).get(second),{teacher:teacherName});
  await saveFacultyProfile(db,teacher,{...profile,revision:saved.revision,active:false,website:{status:'bio',years:12}},'admin');
  assert.equal(await visible(),undefined);
});

test('all workbook dimensions and independent original text round-trip for three languages',async()=>{
  const {db,audit}=harness();
  const first=await saveFacultyProfile(db,teacher,profile,'mock-ops');
  assert.deepEqual((await readFacultyProfile(db,teacher))?.content,content);
  assert.equal(Object.keys(first.content.id!).length,Object.keys(facultyFields).length+1);
  assert.equal((await listFacultyChoices(db))[0].names.en,'模拟 en');
  assert.deepEqual(Object.keys((await listFacultyChoices(db))[0]).sort(),['active','category','id','names']);
  assert.deepEqual(await saveFacultyProfile(db,teacher,profile,'mock-ops'),first);
  await assert.rejects(saveFacultyProfile(db,teacher,{...profile,active:false},'mock-ops'),{status:409});
  assert.equal(audit.length,1);
});

test('legacy names suggest only recognized professional titles and preserve the original title text',()=>{
  assert.deepEqual(facultyTitleSuggestion({name:'模拟姓名 副教授'}),{name:'模拟姓名',professionalTitle:'副教授'});
  assert.deepEqual(facultyTitleSuggestion({name:'模拟姓名高级教师'}),{name:'模拟姓名',professionalTitle:'高级教师'});
  assert.deepEqual(facultyTitleSuggestion({name:'Assoc. Prof. Demo Teacher'}),{name:'Demo Teacher',professionalTitle:'Assoc. Prof.'});
  assert.deepEqual(facultyTitleSuggestion({name:'Guru Besar Pengajar Simulasi'}),{name:'Pengajar Simulasi',professionalTitle:'Guru Besar'});
  for(const name of ['模拟姓名 老师','模拟姓名 助教','Demo Teacher, Teaching Assistant','傅副教授','副教授','模拟姓名教授副教授']){
    assert.equal(facultyTitleSuggestion({name}),undefined);
  }
  assert.equal(facultyTitleSuggestion({name:'模拟姓名 副教授',professionalTitle:'高级教师'}),undefined);
  assert.deepEqual(facultyTitleSuggestion({name:'Assoc. Prof. Demo Teacher',professionalTitle:'Associate Professor'}),
    {name:'Demo Teacher',professionalTitle:'Assoc. Prof.'});
});

test('professional titles are optional, saved per language and kept separate from scheduling names',async()=>{
  const {db,audit}=harness();
  const original={zh:{name:'模拟姓名 副教授'},en:{name:'Assoc. Prof. Demo Teacher'},id:{name:'Pengajar Simulasi'}};
  await saveFacultyProfile(db,teacher,{...profile,content:original},'mock-ops');
  assert.deepEqual((await readFacultyProfile(db,teacher))?.content,original);
  const priorAssignment=await assignedFaculty(db,teacher);
  const correction={...profile,revision:1,content:{...original,
    zh:facultyTitleSuggestion(original.zh),en:facultyTitleSuggestion(original.en)}};
  await saveFacultyProfile(db,teacher,correction,'mock-ops');
  assert.deepEqual((await readFacultyProfile(db,teacher))?.content,correction.content);
  assert.deepEqual(await assignedFaculty(db,teacher),{teacherId:teacher,teacher:'Demo Teacher'});
  assert.deepEqual(priorAssignment,{teacherId:teacher,teacher:'Assoc. Prof. Demo Teacher'});
  await assert.rejects(saveFacultyProfile(db,teacher,{...correction,revision:2,content:{...correction.content,
    zh:{name:'模拟姓名',professionalTitle:'字'.repeat(facultyProfessionalTitleLimit+1)}}},'mock-ops'),{message:'faculty_invalid'});
  assert.equal((await readFacultyProfile(db,teacher))?.revision,2);
  assert.equal(audit.length,2);
});

test('linked titles populate and clear three languages without replacing profile text or inventing translations for legacy titles',async()=>{
  const {db}=harness();
  await saveFacultyProfile(db,teacher,{...profile,active:false,content:{
    zh:{name:'模拟教师',professionalTitle:'副教授'},en:{name:'Assoc. Prof. Demo Teacher'},id:{professionalTitle:' '},
  }},'mock-ops');
  await saveFacultyProfile(db,second,{...profile,content:{id:{name:'Pengajar Simulasi'}}},'mock-ops');
  const directory=await listFacultyDirectory(db);
  const entries=new Map(directory.map(item=>[item.id,item]));
  assert.deepEqual(entries.get(teacher)?.professionalTitles,{zh:'副教授'});
  const titles=entries.get(teacher)?.professionalTitles??{};
  assert.equal(facultyTitleSelection(titles),'associateProfessor');
  assert.equal(facultyTitleLabel(titles,'zh'),'副教授');
  assert.equal(facultyTitleLabel(titles,'id'),'Profesor madya');
  assert.equal(facultyTitleLabel(titles,'en'),'Associate Professor');
  assert.equal(facultyTitleLabel(entries.get(second)?.professionalTitles??{},'zh'),'');
  const legacy={zh:'特聘教授',en:'Visiting Professor'};
  assert.equal(facultyTitleSelection(legacy),'legacy');
  assert.equal(facultyTitleLabel(legacy,'zh'),'特聘教授');
  assert.equal(facultyTitleLabel(legacy,'en'),'Visiting Professor');
  const original={zh:{name:'模拟教师',education:'保留履历'},en:{name:'Demo Teacher'}};
  const linked=withFacultyTitles(original,facultyPresetTitles('seniorTeacher'));
  assert.deepEqual(facultyTitles(linked),{zh:'高级教师',en:'Senior Teacher',id:'Guru senior'});
  assert.deepEqual(withFacultyTitles(linked,facultyPresetTitles('')),original);
  assert.deepEqual(await listFacultyChoices(db),[{id:second,category:'foreign',active:true,names:{id:'Pengajar Simulasi'}}]);
});

test('finance directory returns the effective billing basis, distinguishes pending dates, and omits compensation amounts',async()=>{
  const {db}=harness();
  for(const id of [teacher,second,'mock-future','mock-no-rate'])await saveFacultyProfile(db,id,profile,'mock-ops');
  await saveFacultyRates(db,teacher,{revision:0,terms:[rate(),rate({contractStart:'2026-06-01',kind:'monthly'})]},'mock-finance');
  await saveFacultyRates(db,second,{revision:0,terms:[rate({contractStart:'',kind:'monthly',currency:null,amountMinor:null})]},'mock-finance');
  await saveFacultyRates(db,'mock-future',{revision:0,terms:[rate({contractStart:'2026-10-01'})]},'mock-finance');
  const directory=await listFacultyDirectory(db,'2026-02-01');
  assert.deepEqual(Object.fromEntries(directory.map(entry=>[entry.id,entry.billingMethod])),{
    [teacher]:{kind:'lesson',status:'effective'},[second]:{kind:'monthly',status:'undated'},
    'mock-future':{kind:'lesson',status:'scheduled'},'mock-no-rate':null,
  });
  assert.ok((await listFacultyDirectory(db)).every(entry=>!Object.hasOwn(entry,'billingMethod')));
});

test('employment type is optional, validated, listed and cleared explicitly',async()=>{
  const {db}=harness();
  const initial=await saveFacultyProfile(db,teacher,profile,'mock-ops');
  assert.equal(initial.employmentType,undefined);
  await assert.rejects(saveFacultyProfile(db,teacher,{...profile,revision:1,employmentType:'unknown'},'mock-ops'),{message:'faculty_invalid'});
  await saveFacultyProfile(db,teacher,{...profile,revision:1,employmentType:'part-time'},'mock-ops');
  const legacyUpdate=await saveFacultyProfile(db,teacher,{...profile,revision:2,active:false},'mock-ops');
  assert.equal(legacyUpdate.employmentType,'part-time');
  assert.equal((await listFacultyDirectory(db))[0].employmentType,'part-time');
  await saveFacultyProfile(db,teacher,{...profile,revision:3,employmentType:'full-time'},'mock-ops');
  assert.equal((await readFacultyProfile(db,teacher))?.employmentType,'full-time');
  await saveFacultyProfile(db,teacher,{...profile,revision:4,employmentType:null},'mock-ops');
  assert.equal((await listFacultyDirectory(db))[0].employmentType,undefined);
});

test('photo and CV are validated, stored privately and projected as metadata',async()=>{
  const {db}=harness();
  const photo=Buffer.from([0xff,0xd8,0xff,...Array(27).fill(0)]).toString('base64');
  const cv=Buffer.from('%PDF-1.4 mock content').toString('base64');
  const files={photo:{name:'mock.jpg',type:'image/jpeg',data:photo},cv:{name:'mock.pdf',type:'application/pdf',data:cv}};
  const saved=await saveFacultyProfile(db,teacher,{...profile,files},'mock-ops');
  assert.deepEqual(Object.keys(saved.files.photo!).sort(),['name','size','type']);
  assert.equal((await readFacultyFile(db,teacher,'cv'))?.data,cv);
  await assert.rejects(saveFacultyProfile(db,teacher,{...profile,revision:1,files:{photo:files.cv}},'mock-ops'),{message:'faculty_file'});
});

test('published plans inherit one active teacher through holidays and the same choice is used by private confirmation',async()=>{
  const {db}=harness();
  await saveFacultyProfile(db,teacher,profile,'mock-ops');
  const chosen=await assignedFaculty(db,teacher,'foreign');
  const plan=previewEnrollmentClassSchedule({firstLesson:'2026-11-25T19:00',weeklySchedule:{days:[3],start:'19:00',lessons:2},
    sessions:5,minutes:45,...chosen},['2026-12-02']);
  assert.deepEqual(plan?.meetings.map(({date,periods,teacherId})=>[date,periods,teacherId]),
    [['2026-11-25',2,teacher],['2026-12-09',2,teacher],['2026-12-16',1,teacher]]);
  await assert.rejects(assignedFaculty(db,teacher,'local'),{status:409});
  await saveFacultyProfile(db,teacher,{...profile,revision:1,active:false},'mock-ops');
  assert.equal((await listFacultyChoices(db)).length,0);
  await assert.rejects(assignedFaculty(db,teacher),{status:409});
  const previous={...chosen,teacherType:'foreign'};
  await assert.rejects(classFaculty(db,teacher,'foreign',false,previous),{status:409});
  assert.deepEqual(await classFaculty(db,teacher,'foreign',true,previous),chosen);
  await saveFacultyProfile(db,teacher,{...profile,revision:2,category:'local'},'mock-ops');
  await assert.rejects(classFaculty(db,teacher,'foreign',false,previous),{status:409});
  await saveFacultyProfile(db,second,profile,'mock-ops');
  assert.equal((await classFaculty(db,second,'foreign',false,previous))?.teacherId,second);
  assert.equal(plan?.meetings[0].teacherId,teacher);
});

test('contract dates set phases with calendar-month clamping and finance preserves original compensation wording',async()=>{
  const {db}=harness();
  await saveFacultyProfile(db,teacher,profile,'mock-ops');
  const saved=await saveFacultyRates(db,teacher,example(),'mock-finance');
  assert.equal(facultyEffectiveDate(saved.terms[1]),'2026-04-30');
  assert.equal(facultyRateOn(saved.terms,'2026-04-29')?.amountMinor,12_345);
  assert.equal(facultyRateOn(saved.terms,'2026-04-30')?.amountMinor,20_000);
  assert.equal((await readFacultyRates(db,teacher)).source,original);
  await assert.rejects(saveFacultyRates(db,teacher,{revision:1,source:'',terms:[rate({monthsAfterStart:3})]},'f'),{message:'faculty_rate_phases'});
  await assert.rejects(saveFacultyRates(db,teacher,{revision:0,source:'changed',terms:[rate()]},'f'),{status:409});
});

test('undated structured terms do not price lessons and rate edits retain before and after once',async()=>{
  const {db,audit}=harness();
  await saveFacultyProfile(db,teacher,profile,'mock-ops');
  const pending=[rate({contractStart:'',currency:'IDR',amountMinor:90_000}),
    rate({contractStart:'',currency:'IDR',amountMinor:100_000,monthsAfterStart:3})];
  const input={revision:0,terms:pending,source:'',reason:'Workbook import'};
  const saved=await saveFacultyRates(db,teacher,input,'finance','Mock Finance');
  assert.deepEqual(await saveFacultyRates(db,teacher,input,'finance','Mock Finance'),saved);
  assert.equal(facultyRateOn(saved.terms,start),undefined);
  assert.deepEqual(await quoteTeacherSettlement(db,'class','mock-class',start,start),{kind:'missing'});
  const dated=pending.map(term=>({...term,contractStart:start}));
  await saveFacultyRates(db,teacher,{revision:1,terms:dated,reason:'Date confirmed'},'finance','Mock Finance');
  const {history}=await readFacultyRateDetails(db,teacher);
  assert.deepEqual(history.map(row=>[row.revision,row.reason,row.before,row.after]),[
    [2,'Date confirmed',pending,dated],[1,'Workbook import',[],pending],
  ]);
  assert.equal(history[0].actor,'Mock Finance');
  assert.equal(audit.length,3);
  await saveFacultyProfile(db,second,{...profile,category:'local'},'mock-ops');
  const unknown=rate({contractStart:'',kind:'monthly',currency:null,amountMinor:null,note:'Fulltime'});
  assert.deepEqual((await saveFacultyRates(db,second,{revision:0,terms:[unknown]},'finance')).terms,[unknown]);
  await assert.rejects(saveFacultyRates(db,second,{revision:1,terms:[{...unknown,amountMinor:1}]},'finance'),{status:400});
});

test('settlement freezes approved CNY fee and IDR conversion, rejects cross-stage ranges and overlapping service',async()=>{
  const {db}=harness();
  await saveFacultyProfile(db,teacher,profile,'mock-ops');
  await saveFacultyRates(db,teacher,example(),'mock-finance');
  const before='2026-04-29',after='2026-04-30';
  assert.deepEqual(await quoteTeacherSettlement(db,'class','mock-class',before,after),{kind:'split'});
  const quote=await quoteTeacherSettlement(db,'class','mock-class',before,before);
  assert.equal(quote.kind==='lesson'&&quote.amountMinor,12_345);
  const line={kind:'class',referenceId:'mock-class',lessons:2,lessonFee:0,
    service:{from:before,to:before,rateRevision:1,convertedIDR:555_000,basis:'模拟折算记录'}};
  const other={...line,service:{...line.service,from:after,to:after,convertedIDR:900_000}};
  const draft={number:'MOCK/1',month:'2026-04',revision:null,reason:'',lines:[line,other]};
  const save=(body:unknown)=>saveTeacherSettlement(db,'dev',body,'mock-finance');
  await assert.rejects(save({...draft,lines:[line,line]}),{message:'teacher_settlement_lines_duplicate'});
  await assert.rejects(save({...draft,lines:[{...line,service:{...line.service,to:after}}]}),{message:'teacher_settlement_rate_split'});
  await assert.rejects(save({...draft,lines:[{...line,service:{from:before,to:before,rateRevision:1}}]}),{status:400});
  const record=await save(draft);
  assert.equal((await save(draft)).revision,record.revision);
  assert.equal(record.lines[0].rate?.kind==='lesson'&&record.lines[0].rate.amountMinor,12_345);
  await saveFacultyRates(db,teacher,{revision:1,source:'新协议',terms:[rate({amountMinor:50_000})]},'mock-finance');
  await assert.rejects(save({...draft,number:'MOCK/2',lines:[line]}),
    {message:'teacher_settlement_already_recorded',status:409,number:record.number});
  await assert.rejects(save({...draft,number:'MOCK/2',lines:[{...line,service:{...line.service,to:'2026-04-28',from:'2026-04-28'}}]}),
    {message:'teacher_settlement_rate_changed'});
  const history=await save({...draft,revision:record.revision,reason:'模拟更正折算依据',lines:[{...line,service:{...line.service,basis:'更新凭据'}},other]});
  assert.equal(history.lines[0].rate?.kind==='lesson'&&history.lines[0].rate.amountMinor,12_345);
  assert.equal(summarizeTeacherSettlements((await readTeacherSettlements(db,'dev','2026-04')).records).IDR,1_455_000);
});

test('IDR hours are priced per lesson and monthly contracts are preserved as unallocated',async()=>{
  const {db}=harness();
  await saveFacultyProfile(db,second,{...profile,category:'local'},'mock-ops');
  await saveFacultyRates(db,second,{revision:0,source:'模拟按课时转月薪',terms:[
    rate({currency:'IDR',amountMinor:300_000}),rate({currency:'IDR',kind:'monthly',monthsAfterStart:3,amountMinor:null})
  ]},'mock-finance');
  const line={kind:'appointment',referenceId:'mock-booking',lessons:2,lessonFee:0};
  const inPeriod=(date:string)=>({...line,service:{from:date,to:date,rateRevision:1}});
  const saved=await saveTeacherSettlement(db,'dev',{number:'MOCK-SALARY',month:'2026-04',revision:null,reason:'',
    lines:[inPeriod('2026-04-29'),inPeriod('2026-04-30')]},'mock-finance');
  assert.equal(teacherSettlementLineAmount(saved.lines[0]),600_000);
  assert.equal(teacherSettlementLineAmount(saved.lines[1]),null);
  assert.deepEqual(summarizeTeacherSettlements([saved]),{IDR:600_000,class:0,appointment:600_000,lessons:2,pending:1});
});
