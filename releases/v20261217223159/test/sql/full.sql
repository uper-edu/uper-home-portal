-- Manual only. Supply @wa_review from scripts/whatsapp-lead-history.mts. Stop and roll back on error.
SELECT DATABASE() AS target_database;
SET @plan=CAST(@wa_review AS JSON), @wa_review=NULL, @target=NULL, @when_at=NULL;
SET @action=JSON_UNQUOTE(JSON_EXTRACT(@plan,'$.action'));
SET @guard=CONCAT('uper:',LEFT(SHA2('crm-identity-registry-v1',256),58));
SET @locked=GET_LOCK(@guard,5);
START TRANSACTION;
SELECT e.id,m.created_at INTO @target,@when_at
FROM JSON_TABLE(@plan,'$' COLUMNS(
 env VARCHAR(8) PATH '$.env', dbname VARCHAR(128) PATH '$.dbName', id VARCHAR(64) PATH '$.id',
 lead_id VARCHAR(191) PATH '$.lead', cid CHAR(36) PATH '$.conversation', mid CHAR(36) PATH '$.evidence',
 created VARCHAR(32) PATH '$.created', reason VARCHAR(64) PATH '$.reason', ts VARCHAR(32) PATH '$.at',
 profile_hash CHAR(64) PATH '$.profileHash', settings_hash CHAR(64) PATH '$.settingsHash', n INT PATH '$.count'
)) p
JOIN portal_leads l ON l.id=p.lead_id
JOIN meta_conversion_events e ON e.environment=p.env AND e.id=p.id AND e.business_key=CONCAT('lead:',l.id)
JOIN portal_settings s ON s.id=CONCAT('whatsapp_v1:',p.env)
JOIN whatsapp_conversations c ON c.environment=p.env AND c.id=p.cid AND c.lead_id=l.id
JOIN whatsapp_messages m ON m.environment=p.env AND m.conversation_id=c.id AND m.id=p.mid
WHERE @locked=1 AND BINARY DATABASE()=BINARY p.dbname AND p.env='test'
 AND e.event_name='LeadSubmitted' AND e.mode='test_events' AND e.state='suppressed'
 AND e.reason=p.reason AND e.reason IN ('whatsapp_dataset_missing','whatsapp_page_id_missing')
 AND e.payload IS NULL AND e.attempts=0 AND e.attempt_id IS NULL AND e.claimed_at IS NULL
 AND DATE_FORMAT(e.created_at,'%Y-%m-%d %H:%i:%s.%f')=p.created
 AND NOT EXISTS(SELECT 1 FROM meta_conversion_attempts t WHERE t.environment=p.env AND t.event_id=e.id)
 AND SHA2(CAST(l.profile AS CHAR),256)=p.profile_hash AND SHA2(CAST(s.value AS CHAR),256)=p.settings_hash
 AND m.direction='in' AND m.kind='text' AND m.created_at=CAST(REPLACE(LEFT(p.ts,23),'T',' ') AS DATETIME(6))
 AND m.created_at<=UTC_TIMESTAMP(6)
 AND p.n=(SELECT COUNT(*) FROM whatsapp_messages w WHERE w.environment=p.env AND w.conversation_id=p.cid AND w.kind<>'reaction')
 AND NOT EXISTS(SELECT 1 FROM whatsapp_messages w WHERE w.environment=p.env AND w.conversation_id=p.cid AND w.kind<>'reaction'
   AND NOT (JSON_UNQUOTE(JSON_EXTRACT(@plan,CONCAT('$.turns."',w.id,'"'))) <=>
     SHA2(CAST(JSON_ARRAY(w.direction,w.kind,w.body,w.created_at,w.data->'$.adPrefill',w.data->'$.referral') AS CHAR),256)))
 AND NOT EXISTS(SELECT 1 FROM portal_leads a WHERE a.profile->>'$.identityMergedInto'=l.id)
 AND NOT EXISTS(SELECT 1 FROM identity_candidates i WHERE i.decision='pending' AND l.id IN (i.lead_id,i.candidate_id))
 AND NOT EXISTS(SELECT 1 FROM whatsapp_conversations w WHERE w.environment=p.env AND w.lead_id=l.id AND w.id<>c.id)
 AND NOT EXISTS(SELECT 1 FROM meta_conversion_events v WHERE v.environment=p.env AND v.business_key=e.business_key AND v.event_name='Lead')
 AND NOT EXISTS(SELECT 1 FROM consultation_acquisitions a LEFT JOIN consultation_records r ON r.environment=a.environment AND r.id=a.record_id
   WHERE a.environment=p.env AND a.lead_id=l.id AND (NOT (a.event_id<=>e.id) OR r.id IS NULL OR r.channel<>'whatsapp' OR r.conversation_id<>c.id))
 AND NOT EXISTS(SELECT 1 FROM crm_facts f WHERE f.lead_id=l.id AND f.kind='questionnaire.submitted')
 AND NOT EXISTS(SELECT 1 FROM enrollment_customer_records r JOIN enrollment_orders o ON o.id=r.record_id
   WHERE r.lead_id=l.id AND r.kind='order' AND o.state IN ('paid','recovered','refunding','refunded'))
 AND (@action='release' OR (@action='expired' AND m.created_at<UTC_TIMESTAMP(6)-INTERVAL 7 DAY)
   OR (@action='queue' AND m.created_at>=UTC_TIMESTAMP(6)-INTERVAL 7 DAY
    AND s.value->>'$.mode'='test' AND s.value->>'$.messagingDatasetId'=JSON_UNQUOTE(JSON_EXTRACT(@plan,'$.dataset'))
    AND JSON_UNQUOTE(JSON_EXTRACT(@plan,'$.generation'))=CONCAT('wa:',s.value->>'$.revision')
    AND LENGTH(JSON_UNQUOTE(JSON_EXTRACT(@plan,'$.payload')))>0))
FOR UPDATE OF l,e,s,c,m;

INSERT INTO portal_audit(actor,action,data)
 SELECT 'manual-sql','whatsapp.lead_history',JSON_OBJECT('file','v20261218022720_whatsapp_history.sql','environment','test','review',JSON_REMOVE(CAST(@plan AS JSON),'$.payload','$.turns'),
   'originalTime',e.occurred_at,'dataset',e.dataset_id,'generation',e.generation,'claim',a.id,'record',a.record_id,'claimTime',a.occurred_at)
 FROM meta_conversion_events e LEFT JOIN consultation_acquisitions a ON a.environment=e.environment AND a.event_id=e.id
 WHERE e.environment='test' AND e.id=@target;

-- Only the incorrect acquisition and its never-sent outbox key are released. Customer and transcript stay intact.
DELETE a FROM consultation_acquisitions a JOIN meta_conversion_events e ON e.environment=a.environment AND e.id=a.event_id
 WHERE e.environment='test' AND e.id=@target AND e.business_key=CONCAT('lead:',a.lead_id) AND @action='release';
DELETE FROM meta_conversion_events WHERE environment='test' AND id=@target AND @action='release';

UPDATE consultation_acquisitions SET occurred_at=@when_at
 WHERE environment='test' AND event_id=@target AND @action IN ('queue','expired');
UPDATE meta_conversion_events SET occurred_at=@when_at, state='expired',reason='event_too_old'
 WHERE environment='test' AND id=@target AND @action='expired';
UPDATE meta_conversion_events SET occurred_at=@when_at, state='pending',reason=NULL,next_at=UTC_TIMESTAMP(6),
 generation=JSON_UNQUOTE(JSON_EXTRACT(@plan,'$.generation')),dataset_id=JSON_UNQUOTE(JSON_EXTRACT(@plan,'$.dataset')),
 payload=JSON_UNQUOTE(JSON_EXTRACT(@plan,'$.payload'))
 WHERE environment='test' AND id=@target AND @action='queue';
COMMIT;
SELECT @target AS applied_event,@action AS reviewed_action,RELEASE_LOCK(@guard) AS lock_released;
SET @plan=NULL;
