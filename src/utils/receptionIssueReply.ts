import {receptionOpenIssues,type ReceptionIssue} from './receptionWork';
import {receptionReplyDelivered} from './receptionService';
import type {ReceptionHelp} from './reception';

/** Explicit staff selection, not a language-based guess about whether a reply resolves an issue. */
export function receptionReplyIssueIds(help:ReceptionHelp|undefined,value:unknown):string[]{
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>32||value.some(id=>typeof id!=='string'||!id||id.length>400))throw Object.assign(Error('reception_issue_unavailable'),{status:409});
 const ids=[...new Set(value as string[])],open=receptionOpenIssues(help);
 if(ids.some(id=>!open.some(issue=>issue.id===id)))throw Object.assign(Error('reception_issue_unavailable'),{status:409});
 return ids;
}
/** A focused issue reply must not mark unrelated pending customer questions answered. */
export function receptionIssueReplySources(help:ReceptionHelp|undefined,selected:string[],pending:string[],authorized:readonly string[]=[]){
 const open=receptionOpenIssues(help).filter(i=>!selected.length||selected.includes(i.id));
 const sources=new Set(open.flatMap(i=>i.evidenceIds??(i.evidenceId?[i.evidenceId]:[])));
 const returned=authorized.filter(id=>sources.has(id));
 if(!selected.length)return [...new Set([...pending,...returned])];
 return [...new Set([...pending.filter(id=>sources.has(id)),...returned])];
}
export function authorizedReceptionIssues(help:ReceptionHelp|undefined,authorized:readonly string[]){
 return receptionOpenIssues(help).filter(issue=>(issue.evidenceIds??[issue.evidenceId]).some(source=>source&&authorized.includes(source)));
}
export function markReceptionIssueReplies(help:ReceptionHelp|undefined,ids:string[],state:string,reply:{helpId?:string;messageId:string;actor:string;at:string;text?:string}){
 if(!help||reply.helpId!==help.id||!receptionReplyDelivered(state))return [];
 const changed:ReceptionIssue[]=[];
 for(const issue of receptionOpenIssues(help))if(ids.includes(issue.id)){
  issue.status='responded';issue.resolution={actor:reply.actor,at:reply.at,text:reply.text??'',messageId:reply.messageId};changed.push(issue);
 }
 return changed.map(issue=>issue.id);
}
