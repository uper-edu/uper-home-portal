# Customer reception V4

Customer reception for website Chat and WhatsApp. Local5001 is the isolated acceptance environment. A source merge does not change another environment's database, credentials or sending mode.

Apply preceding WhatsApp release v20261206101950 first. Manually run the matching environment SQL after backup and target/schema checks; then verify the two new tables and one audit row, rerun expecting no data change. Startup only checks schema and never applies SQL. No customer data migration, account/permission changes or outgoing configuration changes.

Rollback: restore previous application; retain new tables and factual activity history. Do not delete customer, message or financial records. Database restoration requires separate approval.

Execute SQL only after approval names the target database and scope. Approval for5001 does not authorize3000,4000,company test or production. Apply SQL manually before loading the application; never attach it to startup or deployment.

The customer sidebar omits empty fields and prioritises current help, contact details, learning needs and enrolment progress. Enrolment facts reuse the customer worklist projection. Human takeover, notes and reply modes retain their existing permissions and transactions.
