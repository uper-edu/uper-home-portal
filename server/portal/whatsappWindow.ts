import {mergeWhatsAppFreeEntryWindow,readWhatsAppFreeEntryWindow} from '../../src/utils/whatsappWindow.ts';
import {receptionThread} from './reception.ts';
import {waEnvironment} from './whatsappSettings.ts';
/** Called only after the authenticated webhook has matched the outbound message's owner.
 * Pricing is operational metadata, never attribution or permission to send a message.
 */
export async function recordWhatsAppWindow(db:any,conversationId:string,status:unknown,clock=new Date()){
 const next=readWhatsAppFreeEntryWindow(status,clock);if(!next)return;
 const row=await receptionThread(db,'whatsapp',conversationId,true,true);if(!row)return;
 const selected=mergeWhatsAppFreeEntryWindow(row.data.whatsappWindowV1,next);
 if(selected===row.data.whatsappWindowV1)return;
 await db.query("UPDATE reception_threads SET data=JSON_SET(data,'$.whatsappWindowV1',CAST(:p3 AS JSON)) WHERE environment=:p1 AND channel='whatsapp' AND conversation_id=:p2",[waEnvironment(),conversationId,JSON.stringify(selected)]);
}
