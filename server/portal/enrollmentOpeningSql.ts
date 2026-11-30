// Shared by public catalog queries; missing or malformed configuration stays closed.
export const publicEnrollmentEnabledSql = `COALESCE((SELECT
  JSON_TYPE(JSON_EXTRACT(value,'$.enrollmentEnabled'))='BOOLEAN'
  AND JSON_EXTRACT(value,'$.enrollmentEnabled')=true
  FROM portal_settings WHERE id='enrollment_rules'),0)=1`;
