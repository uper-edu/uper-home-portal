import {receptionWork} from './receptionWork';
/** Presentation of existing claim/resume/finish operations; never an independent permission grant. */
export function receptionModeControl(row:any,actorId:string){
 const work=receptionWork(row,actorId),restricted=['stopped','unknown'].includes(work.state),colleague=!!row.ownerId&&row.ownerId!==actorId;
 return {value:row.ownerId?true:row.service?.canGenerate?false:null,disabled:!row.canReply||restricted||colleague||!row.ownerId&&!row.service?.canGenerate&&!row.service?.canResume};
}
export function receptionModeAction(row:any,actorId:string,manual:boolean,activeHelp:boolean,canReturn:boolean){
 if(receptionModeControl(row,actorId).disabled)return;
 if(manual)return row.ownerId===actorId?row.mode==='manual'?undefined:'mode':'claim';
 if(row.ownerId===actorId)return activeHelp||row.help&&row.help.state!=='resolved'?canReturn?'finish':'confirm':'mode';
 if(row.service?.canResume)return 'resume';
}
