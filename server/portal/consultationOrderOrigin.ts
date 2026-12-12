type Client = {query(sql:string,args?:unknown[]):Promise<{rows:any[]}>};
const chatId=/^[a-zA-Z0-9_-]{1,191}$/;

export async function readEnrollmentChatConversation(db:Client,environment:string,visitorId:string,input:unknown){
  if(input===undefined)return undefined;
  const anchor=input as {conversationId?:unknown;messageId?:unknown}|null;
  if(typeof anchor?.conversationId!=='string'||!chatId.test(anchor.conversationId)||
     typeof anchor.messageId!=='string'||!chatId.test(anchor.messageId))return null;
  const [row]=(await db.query(`SELECT c.id FROM conversations c
    JOIN consultation_records cr ON cr.environment=:p1 AND cr.channel='web' AND cr.conversation_id=c.id
    JOIN messages m ON m.conversation_id=c.id AND m.id=:p4 AND m.role='assistant' AND m.status='completed'
      AND JSON_TYPE(m.metadata->'$.enrollment')='OBJECT'
    WHERE c.visitor_id=:p2 AND c.id=:p3`,[environment,visitorId,anchor.conversationId,anchor.messageId])).rows;
  return row?.id??null;
}

// The original order must identify its own intent. A later intent may be linked to an existing order.
export const consultationOrderOriginJoins=`
  LEFT JOIN whatsapp_enrollment_links w ON w.environment=:p1 AND w.kind='order' AND w.record_id=o.id
  LEFT JOIN consultation_service_requests s ON s.environment=:p1 AND s.id=a.attribution->>'$.emailTouch.serviceId'
  LEFT JOIN consultation_records service_chat ON service_chat.environment=s.environment AND service_chat.id=s.record_id
  LEFT JOIN enrollment_application_intents chat_intent ON chat_intent.environment=:p1 AND chat_intent.order_id=o.id
    AND chat_intent.id=o.data->>'$.intentId'
    AND (JSON_CONTAINS_PATH(chat_intent.data,'one','$.chatConversationId') OR a.attribution->>'$.via'='ai_chat')
    AND w.conversation_id IS NULL AND service_chat.conversation_id IS NULL
  LEFT JOIN consultation_records direct_chat ON direct_chat.environment=chat_intent.environment AND direct_chat.channel='web'
    AND direct_chat.conversation_id=CASE
      WHEN JSON_CONTAINS_PATH(chat_intent.data,'one','$.chatConversationId')
        THEN chat_intent.data->>'$.chatConversationId'
      ELSE (SELECT IF(COUNT(*)=1,MIN(candidate.conversation_id),NULL)
        FROM conversations browser_chat
        JOIN consultation_records candidate ON candidate.environment=chat_intent.environment
          AND candidate.channel='web' AND candidate.conversation_id=browser_chat.id
        WHERE browser_chat.visitor_id=chat_intent.visitor_id AND candidate.first_qualified_at<=chat_intent.created_at)
    END
    AND (direct_chat.data->>'$.identityReview.state' IS NULL OR direct_chat.data->>'$.identityReview.state'<>'pending')
    AND EXISTS(SELECT 1 FROM portal_leads chat_customer WHERE chat_customer.id=direct_chat.lead_id
      AND COALESCE(NULLIF(chat_customer.profile->>'$.identityMergedInto','null'),chat_customer.id)=customer.id)
    AND COALESCE(customer.profile->>'$.identityLifecycle','')<>'pending'`;
