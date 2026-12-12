import type {Employee} from './identity.ts';
import {receptionAccess,receptionThread} from './reception.ts';
import type {ReceptionChannel} from '../../src/utils/reception.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {waEnvironment} from './whatsappSettings.ts';

type Db = {query:(sql:string,args:unknown[])=>Promise<{rows:any[]}>};

// Personal CRM receipt only. Never send a WhatsApp read receipt. An older tab, legacy
// client or delayed request cannot acknowledge a later inbound the agent has not seen.
export async function markVisibleInbound(db:Db,e:Employee,channel:ReceptionChannel,id:string,messageId:unknown){
  const access=await receptionAccess(db,e,channel,id,true,true);
  if(typeof messageId!=='string'||!messageId||messageId.length>191)return {saved:false};
  const env=waEnvironment();
  const last=(channel==='web'
    ?await db.query("SELECT id,created_at FROM messages WHERE conversation_id=:p1 AND role='user' AND status<>'generating' ORDER BY created_at DESC,sequence DESC,id DESC LIMIT 1",[id])
    :await db.query("SELECT id,created_at FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction='in' AND kind<>'reaction' ORDER BY created_at DESC,id DESC LIMIT 1",[env,id])).rows[0];
  if(!last||last.id!==messageId)return {saved:false};
  const at=last.created_at instanceof Date?last.created_at:crmInstant(last.created_at);
  if(!at||!Number.isFinite(at.getTime()))return {saved:false};
  const state=access.row??(await receptionThread(db,channel,id,true,true))!;
  const previous=crmInstant(state.data.reads?.[e.id]);
  if(previous&&previous.getTime()>at.getTime())return {saved:false};
  if(state.data.readIds?.[e.id]!==messageId){
    state.data.reads={...state.data.reads,[e.id]:at.toISOString()};
    state.data.readIds={...state.data.readIds,[e.id]:messageId};
    await db.query('UPDATE reception_threads SET data=:p4 WHERE environment=:p1 AND channel=:p2 AND conversation_id=:p3',[env,channel,id,state.data]);
  }
  return {saved:true,messageId};
}
