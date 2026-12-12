import {whatsAppBusinessPhoneLast4} from '../../src/utils/whatsapp.ts';
import {recordBillingReceipt} from './whatsappBilling.ts';
import {receptionInbound} from './reception.ts';
import {receptionServicePolicy,readWhatsAppReaction} from '../../src/utils/receptionService.ts';
import {markReceptionMessageCoverage,releaseReceptionReplyCoverage} from './receptionPending.ts';
import {confirmEnrollmentWhatsAppPermission} from './enrollmentWhatsAppConsent.ts';
import {receiveEnrollmentWhatsAppNoticeStatus} from './enrollmentWhatsAppNotices.ts';
import {confirmWhatsAppPrefill} from './whatsappPrefill.ts';
import {publishReceptionChange} from './receptionEvents.ts';
import {markReceptionDelivery,receptionThread,raiseReceptionHelp} from './reception.ts';
import {resolveWhatsAppEntry} from './whatsappEntry.ts';
import {createHash,timingSafeEqual,randomUUID} from 'node:crypto';
import express,{type Express} from 'express';
import {pool,tx} from './store.ts';
import {readWhatsAppSettings,whatsAppCredential,waEnvironment} from './whatsappSettings.ts';
import {advanceDelivery,type WhatsAppDelivery} from '../../src/utils/whatsapp.ts';
import {lockIdentityRegistry} from './identityConsolidation.ts';
import {discoverIdentity} from './identityReview.ts';
import {recordWhatsAppWindow} from './whatsappWindow.ts';
export {validWhatsAppSignature,waMessageIdentity} from './whatsappProtocol.ts';
import {validWhatsAppSignature,waMessageIdentity} from './whatsappProtocol.ts';
/** Called inside the same transaction as the durable webhook receipt. */
export async function receiveWhatsApp(db:any,payload:any,now=new Date(),changes=new Set<string>()){
  const env=waEnvironment(),settings=await readWhatsAppSettings(db),results:string[]=[];
  if(payload?.object!=='whatsapp_business_account')throw Object.assign(Error('whatsapp_webhook_invalid'),{status:400});
  for(const entry of payload.entry??[]){
    if(entry.id!==settings.wabaId)throw Object.assign(Error('whatsapp_waba_mismatch'),{status:403});
    for(const change of entry.changes??[]){
      if(change.field==='message_template_status_update'){
        const event=change.value;
        if(typeof event?.message_template_name==='string'&&typeof event.message_template_language==='string'&&['APPROVED','REJECTED','PAUSED','DISABLED','PENDING'].includes(event.event))
          await db.query('UPDATE whatsapp_templates SET status=:p4,updated_at=UTC_TIMESTAMP(6) WHERE environment=:p1 AND name=:p2 AND language=:p3',[env,event.message_template_name,event.message_template_language,event.event]);
        continue;
      }
      if(change.field!=='messages')continue;
      const value=change.value;
      if(value?.metadata?.phone_number_id!==settings.phoneNumberId)throw Object.assign(Error('whatsapp_phone_mismatch'),{status:403});
      for(const status of value.statuses??[]){
        if(!['sent','delivered','read','failed'].includes(status.status)||typeof status.id!=='string')continue;
        const callback=typeof status.biz_opaque_callback_data==='string'?status.biz_opaque_callback_data:'';
        if(settings.enrollmentNotices?.enabled||callback.startsWith('enrollment:')){const notice=await receiveEnrollmentWhatsAppNoticeStatus(db,status,now);if(notice?.handled){await recordBillingReceipt(db,settings,status,now,{id:notice.messageId,conversation_id:notice.conversationId,actor:'enrollment'});if(notice.conversationId){await recordWhatsAppWindow(db,notice.conversationId,status,now);changes.add(notice.conversationId);}continue;}}
        const row=(await db.query("SELECT * FROM whatsapp_messages WHERE environment=:p1 AND direction='out' AND (provider_id=:p2 OR (id=:p3 AND provider_id IS NULL)) FOR UPDATE",[env,status.id,callback])).rows[0];
        await recordBillingReceipt(db,settings,status,now,row);
        if(row){
          await recordWhatsAppWindow(db,row.conversation_id,status,now);
          const next=advanceDelivery(row.state,status.status as WhatsAppDelivery);
          await markReceptionDelivery(db,'whatsapp',row.conversation_id,row.id,row.actor,next,now);changes.add(row.conversation_id);
          await db.query('UPDATE whatsapp_messages SET state=:p3,provider_id=:p5,data=JSON_SET(data,\'$.receipt\',CAST(:p4 AS JSON)) WHERE environment=:p1 AND id=:p2',[env,row.id,next,JSON.stringify({at:status.timestamp,errors:status.errors?.map((e:any)=>({code:e.code})),pricing:status.pricing??row.data?.receipt?.pricing,conversation:status.conversation??row.data?.receipt?.conversation}),status.id]);
          if(row.actor==='ai')await markReceptionMessageCoverage(db,row.conversation_id,row.id,row.data?.receptionReplyTo??[],next);
          if(next==='failed'){
            await raiseReceptionHelp(db,'whatsapp',row.conversation_id,'Message delivery needs verification',row.id,undefined,now,{category:'delivery_failure',...(row.actor==='ai'?{pause:'delivery_failure' as const,code:'provider_delivery_failed',recoverOnInbound:true}:{})});
            await db.query("UPDATE whatsapp_conversations SET control='waiting',revision=revision+1 WHERE environment=:p1 AND id=:p2 AND control='ai' AND owner_id IS NULL",[env,row.conversation_id]);
          }
        }
      }
      for(const message of value.messages??[]){
        if(typeof message.id!=='string'||message.id.length>191||message.type==='system'||message.group_id||message.context?.group_id||value.group_id)continue;
        if((await db.query('SELECT id FROM whatsapp_messages WHERE environment=:p1 AND provider_id=:p2',[env,message.id])).rows.length)continue;
        const sender=waMessageIdentity(message,(value.contacts??[]).find((c:any)=>c.user_id===message.from_user_id||c.wa_id===message.from));
        const contact=(value.contacts??[]).find((c:any)=>c.user_id===sender.bsuid||c.wa_id===sender.waId)||{};
        const orderPermission=await confirmEnrollmentWhatsAppPermission(db,message,sender,settings.phoneNumberId,now);
        if(orderPermission){if(orderPermission.conversationId){changes.add(orderPermission.conversationId);if(orderPermission.messageId)results.push(orderPermission.messageId);}continue;}
        const confirmation=await confirmWhatsAppPrefill(db,message,sender,settings.phoneNumberId,now);
        if(confirmation){if(confirmation.conversationId){changes.add(confirmation.conversationId);results.push(confirmation.messageId!);}continue;}
        await lockIdentityRegistry(db);
        if((await db.query('SELECT id FROM whatsapp_messages WHERE environment=:p1 AND provider_id=:p2 FOR UPDATE',[env,message.id])).rows.length)continue;
        const identities=(await db.query("SELECT * FROM whatsapp_identities WHERE environment=:p1 AND business_id=:p2 AND (external_id=:p3 OR external_id=:p4 OR data->>'$.waId'=:p4) FOR UPDATE",[env,settings.businessId,sender.key,sender.waId??''])).rows;
        let identity=identities.find((r:any)=>r.external_id===sender.key)??identities.find((r:any)=>r.external_id===sender.waId&&!r.data?.bsuid);
        if(message.type==='reaction'&&!identity)continue;
        if(!identity){
          const id=randomUUID(),leadId=randomUUID(),at=now.toISOString();
          // A platform profile name is evidence, not a confirmed legal/contact name.
          const name=String(contact.profile?.name??'WhatsApp').slice(0,191);
          const profile={id:leadId,fullName:name,name,
            whatsapp:sender.waId&&/^\d{6,20}$/.test(sender.waId)?'+'+sender.waId:undefined,
            entryPoint:'whatsapp',team:'sales',owner:null,tier:'Unqualified',identityLifecycle:'independent',
            whatsappQualification:'pending',currentStage:'progress:unreached',submittedAt:at};
          await db.query('INSERT INTO portal_leads(id,profile,created_at) VALUES(:p1,:p2,:p3)',[leadId,profile,now]);
          await db.query('INSERT INTO whatsapp_identities(environment,id,business_id,external_id,lead_id,data,created_at) VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7)',[env,id,settings.businessId,sender.key,leadId,{...sender,displayName:contact.profile?.name??'',binding:'channel_only'},now]);
          identity={id,lead_id:leadId};
          // The legacy visitor_id column records evidence IDs. No website visitor/session is created.
          if(await discoverIdentity(db,id,leadId,profile))
            await db.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[leadId,{...profile,identityLifecycle:'pending'}]);
        }else if(sender.bsuid){
          await db.query('UPDATE whatsapp_identities SET external_id=:p3,data=JSON_SET(data,\'$.bsuid\',:p4) WHERE environment=:p1 AND id=:p2',[env,identity.id,sender.key,sender.bsuid]);
        }
        const at=Number(message.timestamp)*1000;
        if(!Number.isFinite(at)||at<=0||at>now.getTime()+300000)throw Object.assign(Error('whatsapp_message_time_invalid'),{status:400});
        let conversation=(await db.query('SELECT * FROM whatsapp_conversations WHERE environment=:p1 AND identity_id=:p2 FOR UPDATE',[env,identity.id])).rows[0];
        if(message.type==='reaction'&&!conversation)continue;
    if(!conversation){
          conversation={id:randomUUID(),control:'ai'};
          await db.query("INSERT INTO whatsapp_conversations(environment,id,identity_id,lead_id,control,owner_id,revision,last_inbound_at,updated_at,source) VALUES(:p1,:p2,:p3,:p4,'ai',NULL,0,:p5,:p6,:p7)",[env,conversation.id,identity.id,identity.lead_id,new Date(at),now,{}]);
        }

        if(message.type==='reaction'){
          const reaction=readWhatsAppReaction(message.reaction);if(!reaction)continue;
          const target=(await db.query('SELECT id FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND provider_id=:p3',[env,conversation.id,reaction.messageId])).rows[0];
          if(!target)continue;
          const mid=randomUUID();await db.query("INSERT INTO whatsapp_messages(environment,id,conversation_id,provider_id,request_id,direction,actor,kind,body,state,data,created_at) VALUES(:p1,:p2,:p3,:p4,NULL,'in','customer','reaction',:p5,'received',:p6,:p7)",[env,mid,conversation.id,message.id,reaction.emoji,{reaction,receivedAt:now.toISOString()},new Date(at)]);
          changes.add(conversation.id);results.push(mid);continue;
        }

        const body=typeof message.text?.body==='string'?message.text.body.slice(0,16000):
          String(message[message.type]?.caption??message.interactive?.button_reply?.title??message.interactive?.list_reply?.title??'').slice(0,16000);
        const mid=randomUUID(),media=message[message.type];
        await db.query("INSERT INTO whatsapp_messages(environment,id,conversation_id,provider_id,request_id,direction,actor,kind,body,state,data,created_at) VALUES(:p1,:p2,:p3,:p4,NULL,'in','customer',:p5,:p6,'received',:p7,:p8)",[env,mid,conversation.id,message.id,message.type,body,{businessPhoneLast4:whatsAppBusinessPhoneLast4(value.metadata?.display_phone_number),contactReview:{state:body.trim()?'pending':'not_needed'},handling:{version:receptionServicePolicy,state:'pending',receivedAt:now.toISOString()},media:media?.id?{id:media.id,mime:media.mime_type,filename:media.filename}:undefined,referral:message.referral??null,interactive:message.interactive??null,replyTo:typeof message.context?.id==='string'?message.context.id:undefined},new Date(at)]);
        const captured=message.referral?{...message.referral,status:'reported'}:await resolveWhatsAppEntry(db,body,sender.key,settings.phoneNumberId);
        const referral=captured?{...captured,observedAt:captured.kind==='first_party_entry'?captured.observedAt:new Date(at).toISOString(),receivedAt:now.toISOString()}:null;
        const source={first:conversation.source?.first??referral??{kind:'direct'},last:referral??conversation.source?.last??{kind:'direct'}};
        // Provider timestamps cannot reopen an already expired service window via delayed delivery.
        await db.query("UPDATE whatsapp_conversations SET last_inbound_at=GREATEST(last_inbound_at,:p3),updated_at=:p4,revision=revision+1,owner_id=IF(control='closed',NULL,owner_id),control=IF(control='closed','ai',control),source=:p5 WHERE environment=:p1 AND id=:p2",[env,conversation.id,new Date(at),now,source]);
        await db.query("INSERT INTO whatsapp_jobs(environment,id,conversation_id,message_id,state,created_at) VALUES(:p1,:p2,:p3,:p4,'pending',:p5)",[env,mid,conversation.id,mid,now]);
        const contactThread=await receptionThread(db,'whatsapp',conversation.id,true);
        if(contactThread&&contactThread.data.contactReviewVersion!==1){contactThread.data.contactReviewVersion=1;await (await import('./reception.ts')).saveReception(db,contactThread);}
        await receptionInbound(db,'whatsapp',conversation.id,mid,identity.lead_id,now);
        results.push(mid);changes.add(conversation.id);
      }
    }
  }
  return results;
}
export function mountWhatsAppWebhook(app:Express){
  const path='/api/integrations/whatsapp/webhook';
  app.get(path,async(q,r)=>{
    try{
      const settings=await readWhatsAppSettings(pool),credential=await whatsAppCredential(pool,settings);
      const supplied=String(q.query['hub.verify_token']??''),expected=credential?.verifyToken??'';
      const equal=expected&&supplied.length===expected.length&&timingSafeEqual(Buffer.from(supplied),Buffer.from(expected));
      if(q.query['hub.mode']!=='subscribe'||!equal)return void r.status(403).end();
      r.type('text').send(String(q.query['hub.challenge']??''));
    }catch{r.status(503).end();}
  });
  app.post(path,express.raw({type:'application/json',limit:'3mb'}),async(q,r)=>{
    try{
      const raw=q.body;
      if(!Buffer.isBuffer(raw))return void r.status(400).end();
      const settings=await readWhatsAppSettings(pool),credential=await whatsAppCredential(pool,settings);
      if(!validWhatsAppSignature(raw,q.get('X-Hub-Signature-256'),credential?.appSecret??''))return void r.status(403).end();
      const payload=JSON.parse(raw.toString('utf8')),hash=createHash('sha256').update(raw).digest('hex'),changes=new Set<string>();
      await tx(async db=>{
        await db.query('SELECT value FROM portal_settings WHERE id=:p1 FOR SHARE',['whatsapp_v1:'+waEnvironment()]);
        if((await db.query('SELECT id FROM whatsapp_webhook_receipts WHERE environment=:p1 AND id=:p2 FOR UPDATE',[waEnvironment(),hash])).rows.length)return;
        await receiveWhatsApp(db,payload,new Date(),changes);
        await db.query('INSERT INTO whatsapp_webhook_receipts(environment,id,created_at) VALUES(:p1,:p2,UTC_TIMESTAMP(6))',[waEnvironment(),hash]);
      });
      for(const id of changes)publishReceptionChange('whatsapp',id);
      r.status(200).end();
    }catch(e){r.status((e as any).status??503).end();}
  });
}
