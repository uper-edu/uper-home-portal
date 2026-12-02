-- MANUAL ONLY. MySQL 8, v20 ready. Run with a batch client that stops at the first error.
-- Set @uper_expected_database to the target database name, checked independently, before running.
-- Gives CRM customers created by a learner's own enrollment the verified campaign of their first
-- enrollment record as first touch, as releases/v20261202201629 does for new enrollments.
-- Re-running changes nothing: updated customers already carry campaignId and are excluded.
-- No schema change. Business data outside the selected customer profiles is not modified.

DO CASE WHEN @uper_expected_database IS NOT NULL
  AND BINARY @uper_expected_database = BINARY DATABASE()
  AND VERSION() REGEXP '^8[.]' AND VERSION() NOT LIKE '%MariaDB%'
  THEN 0 ELSE JSON_EXTRACT('Verify MySQL 8 and the target database', '$') END;

DO CASE WHEN (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND (
    (TABLE_NAME='portal_leads' AND COLUMN_NAME IN ('id','profile'))
    OR (TABLE_NAME='enrollment_customer_records' AND COLUMN_NAME IN ('kind','record_id','lead_id','created_at'))
    OR (TABLE_NAME='enrollment_record_attribution' AND COLUMN_NAME IN ('kind','record_id','attribution'))
    OR (TABLE_NAME='campaign_promotion_index' AND COLUMN_NAME IN ('p','campaign_id'))
    OR (TABLE_NAME='trial_campaigns' AND COLUMN_NAME IN ('id','code','config'))
    OR (TABLE_NAME='portal_audit' AND COLUMN_NAME IN ('actor','action','data'))))=17
  AND EXISTS(SELECT 1 FROM trial_schema_versions WHERE version=20 AND state='ready')
  THEN 0 ELSE JSON_EXTRACT('Incompatible enrollment first-touch schema', '$') END;

START TRANSACTION;

DROP TEMPORARY TABLE IF EXISTS uper_enrollment_first_touch_20261202202613;
CREATE TEMPORARY TABLE uper_enrollment_first_touch_20261202202613 (
  lead_id VARCHAR(191) NOT NULL PRIMARY KEY,
  campaign_code VARCHAR(191) NOT NULL,
  campaign_name TEXT NULL,
  promotion_id VARCHAR(191) NOT NULL,
  link JSON NOT NULL,
  medium VARCHAR(191) NULL
);

-- Candidates: enrollment-created, unmerged customers without any first touch, whose earliest
-- enrollment record carries a verified promotion that still resolves to the recorded campaign.
INSERT INTO uper_enrollment_first_touch_20261202202613(lead_id,campaign_code,campaign_name,promotion_id,link,medium)
SELECT l.id, c.code, c.config->>'$.name', pl.link_id, pl.link, pl.medium
FROM portal_leads l
JOIN enrollment_customer_records r ON r.lead_id=l.id
  AND NOT EXISTS (SELECT 1 FROM enrollment_customer_records e WHERE e.lead_id=r.lead_id
    AND (e.created_at<r.created_at OR (e.created_at=r.created_at
      AND (e.kind<r.kind OR (e.kind=r.kind AND e.record_id<r.record_id)))))
JOIN enrollment_record_attribution a ON a.kind=r.kind AND a.record_id=r.record_id
JOIN campaign_promotion_index i ON i.p=a.attribution->>'$.promotionId'
JOIN trial_campaigns c ON c.id=i.campaign_id AND c.code=a.attribution->>'$.campaignId'
JOIN JSON_TABLE(c.config,'$.promotionLinks[*]' COLUMNS(
  link JSON PATH '$', link_id VARCHAR(191) PATH '$.id', medium VARCHAR(191) PATH '$.medium')) pl ON pl.link_id=i.p
WHERE l.profile->>'$.entryPoint'='enrollment'
  AND a.attribution->>'$.verified'='true'
  AND IFNULL(l.profile->>'$.campaignId','null')='null'
  AND IFNULL(l.profile->>'$.campaign','null')='null'
  AND IFNULL(l.profile->>'$.promotionLinkStatus','null')='null'
  AND IFNULL(l.profile->>'$.identityMergedInto','null')='null';

-- The conditions are repeated so a profile changed after the candidate read is left alone.
UPDATE portal_leads l
JOIN uper_enrollment_first_touch_20261202202613 t ON t.lead_id=l.id
SET l.profile=JSON_SET(l.profile,
  '$.campaignId',t.campaign_code,
  '$.campaign',t.campaign_name,
  '$.rawPromotionLinkId',t.promotion_id,
  '$.promotionLinkId',t.promotion_id,
  '$.promotionLinkStatus','verified',
  '$.promotionSnapshot',t.link,
  '$.placement',t.medium)
WHERE l.profile->>'$.entryPoint'='enrollment'
  AND IFNULL(l.profile->>'$.campaignId','null')='null'
  AND IFNULL(l.profile->>'$.campaign','null')='null'
  AND IFNULL(l.profile->>'$.promotionLinkStatus','null')='null'
  AND IFNULL(l.profile->>'$.identityMergedInto','null')='null';

INSERT INTO portal_audit(actor,action,data)
SELECT 'system','lead.first_touch_backfill',JSON_OBJECT(
  'leadId',t.lead_id,'campaignId',t.campaign_code,'promotionLinkId',t.promotion_id,
  'sql','v20261202202613_enrollment_first_touch_backfill.sql')
FROM uper_enrollment_first_touch_20261202202613 t
JOIN portal_leads l ON l.id=t.lead_id
WHERE l.profile->>'$.promotionLinkStatus'='verified'
  AND l.profile->>'$.campaignId'=t.campaign_code
  AND l.profile->>'$.promotionLinkId'=t.promotion_id
  AND NOT EXISTS (SELECT 1 FROM portal_audit p WHERE p.action='lead.first_touch_backfill'
    AND p.data->>'$.leadId'=t.lead_id
    AND p.data->>'$.sql'='v20261202202613_enrollment_first_touch_backfill.sql');

COMMIT;

DROP TEMPORARY TABLE IF EXISTS uper_enrollment_first_touch_20261202202613;

-- Verification 1: customers updated by this file (expected: the dry-run list).
SELECT l.business_number, l.profile->>'$.campaignId' AS campaign_id, l.profile->>'$.promotionLinkId' AS promotion_link_id,
  p.created_at AS audited_at
FROM portal_audit p JOIN portal_leads l ON l.id=p.data->>'$.leadId'
WHERE p.action='lead.first_touch_backfill' AND p.data->>'$.sql'='v20261202202613_enrollment_first_touch_backfill.sql'
ORDER BY l.business_number;

-- Verification 2: remaining candidates (expected: 0).
SELECT COUNT(*) AS remaining_candidates
FROM portal_leads l
JOIN enrollment_customer_records r ON r.lead_id=l.id
  AND NOT EXISTS (SELECT 1 FROM enrollment_customer_records e WHERE e.lead_id=r.lead_id
    AND (e.created_at<r.created_at OR (e.created_at=r.created_at
      AND (e.kind<r.kind OR (e.kind=r.kind AND e.record_id<r.record_id)))))
JOIN enrollment_record_attribution a ON a.kind=r.kind AND a.record_id=r.record_id
JOIN campaign_promotion_index i ON i.p=a.attribution->>'$.promotionId'
JOIN trial_campaigns c ON c.id=i.campaign_id AND c.code=a.attribution->>'$.campaignId'
WHERE l.profile->>'$.entryPoint'='enrollment'
  AND a.attribution->>'$.verified'='true'
  AND IFNULL(l.profile->>'$.campaignId','null')='null'
  AND IFNULL(l.profile->>'$.campaign','null')='null'
  AND IFNULL(l.profile->>'$.promotionLinkStatus','null')='null'
  AND IFNULL(l.profile->>'$.identityMergedInto','null')='null';
