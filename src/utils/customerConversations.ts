import {normalizeCrmMessage} from './crmMessageTime';
import type {ConversationMessage,ConversationRecord} from './crmConversations';
import type {CrmLanguage} from './crmLanguage';
export function customerConversationSelection(records:ConversationRecord[],context?:{conversationId?:string},selected=''){
 const target=context?.conversationId;
 if(target)return records.find(r=>r.id===target||r.channel==='web'&&r.conversationId===target)?.id??'';
 return records.some(r=>r.id===selected)?selected:records[0]?.id??'';
}
export function customerConversationMessage(row:any,record:ConversationRecord):ConversationMessage{
 const note=row.direction==='note',system=['service','system','enrollment'].includes(row.actor)||row.role==='system';
 return normalizeCrmMessage({id:row.id,conversation_id:record.conversationId,conversation_key:record.id,channel:record.channel,request_id:row.request_id,
  direction:row.direction,actor:row.actor,kind:row.kind,historyKey:row.historyKey,historyAt:row.historyAt,role:row.direction==='in'?'user':note||system?'system':'assistant',content:row.body??'',status:row.state,error:row.error,source:record.source,metadata:{...row.data,internalNote:note},created_at:row.created_at,timestamp:row.created_at});
}
export function mergeCustomerConversationMessages(previous:ConversationMessage[],next:ConversationMessage[]){
 const rows=new Map(previous.map(m=>[m.channel+':'+m.direction+':'+m.id,m]));for(const row of next)rows.set(row.channel+':'+row.direction+':'+row.id,row);return [...rows.values()];
}
export function customerConversationAuthor(message:ConversationMessage,lang:CrmLanguage){
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 if(message.role==='user')return t('客户','Customer','Pelanggan');
 const name=message.metadata?.employeeName??message.actor;
 if(message.metadata?.internalNote)return name||t('员工','Staff','Staf');
 if(message.role==='system'||message.metadata?.followupAction)return message.actor==='enrollment'?t('报名通知','Enrollment update','Pembaruan pendaftaran'):t('UPER系统','UPER system','Sistem UPER');
 if(message.actor==='ai'||!message.actor&&!message.metadata?.humanService)return t('AI自动回复','AI reply','Balasan AI');
 return name||t('人工回复','Staff reply','Balasan staf');
}
export function customerConversationChannel(record:Pick<ConversationRecord,'channel'|'source'>,lang:CrmLanguage){
 if(record.channel==='whatsapp')return 'WhatsApp';
 if(record.source==='contact_form')return lang==='zh'?'联系表单':lang==='id'?'Formulir kontak':'Contact form';
 return lang==='zh'?'官网AI Chat':lang==='id'?'AI Chat situs':'Website AI Chat';
}
