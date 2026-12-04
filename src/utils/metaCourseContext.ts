/** Public commercial identifiers only. Never derive identity from a title or Batch number. */
export type MetaCourseContext = {
  courseId?:string; templateId?:string; classId?:string;
  level?:string; format?:'standard'|'small'|'one-on-one'; teacherOrigin?:'china'|'indonesia';
};
export function metaCourseContext(value:unknown):MetaCourseContext {
  if(!value||typeof value!=='object')return {};
  const input=value as Record<string,unknown>,result:MetaCourseContext={};
  for(const key of ['courseId','templateId','classId'] as const)
    if(typeof input[key]==='string'&&/^[a-zA-Z0-9-]{1,100}$/.test(input[key]))result[key]=input[key];
  if(typeof input.level==='string'&&['HSK 1','HSK 2','HSK 3','HSK 4','HSK 4A','HSK 4B'].includes(input.level))result.level=input.level;
  if(input.format==='standard'||input.format==='small'||input.format==='one-on-one')result.format=input.format;
  if(input.teacherOrigin==='china'||input.teacherOrigin==='indonesia')result.teacherOrigin=input.teacherOrigin;
  return result;
}
export function enrollmentMetaCourse(record:{id?:string;courseId?:string;templateId?:string;level?:string;format?:string;teacherType?:string}):MetaCourseContext {
  return metaCourseContext({...record,classId:record.id,teacherOrigin:record.teacherType==='foreign'?'china':record.teacherType==='local'?'indonesia':undefined});
}
/** Same field meanings in Pixel and CAPI. Metadata does not require a monetary value. */
export function metaCourseData(value:unknown) {
  const course=metaCourseContext(value);
  return {
    ...(course.courseId?{content_ids:[course.courseId],content_type:'product',course_id:course.courseId}:{}),
    ...(course.templateId?{template_id:course.templateId}:{}),...(course.classId?{class_id:course.classId}:{}),
    ...(course.level?{hsk_level:course.level}:{}),...(course.format?{class_format:course.format}:{}),
    ...(course.teacherOrigin?{teacher_origin:course.teacherOrigin}:{}),
  };
}
