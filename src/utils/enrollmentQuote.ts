export type EnrollmentQuote={version:string;price:number;currency:'IDR';firstLesson:string;schedule:string;timeZone?:string;minutes?:number;sessions?:number;teacherType?:'local'|'foreign'};
/** Comparison of public terms only. This is not an authorization token or a client-supplied price. */
export function enrollmentQuoteVersion(value:{id?:string;price:number;firstLesson?:string;schedule?:string;timeZone?:string;minutes?:number;sessions?:number;teacherType?:string}){
 return JSON.stringify([value.id??'',value.price,'IDR',value.firstLesson??'',value.schedule??'',value.timeZone??'Asia/Jakarta',value.minutes??null,value.sessions??null,value.teacherType??null]);
}
