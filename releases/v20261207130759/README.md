# CTWA to WhatsApp to website enrollment attribution

Local main implementation and simulated acceptance only. No commit, push, company test or production deployment is authorized.

## Schema and behavior

Reuse existing WhatsApp, reception, enrollment and Meta tables. No new DDL, seed, backfill or environment variables. No SQL is required by this version. Existing schema prerequisites must already have been prepared manually; startup remains read-only. Do not rerun historical migrations.

Keep signed referral evidence separate from customer identity. Links are transferable. Personal CTWA matching requires the same canonical contact, the observed phone, no identity conflict, original click retention and aligned targets. Website checkout stays website; never add a second messaging Purchase.

Lead and LeadSubmitted share the customer lock and a locking current read. Pending, sending, accepted and unknown claim qualification. Definitively unsent terminal events do not block the other legitimate lane; old events remain unchanged and are never revived or replayed.

WhatsApp LeadSubmitted additionally rechecks the original click observation immediately before delivery. Expired or unverifiable click data is omitted; contact-only matching requires the captured valid contact hash and configured Page ID. Otherwise the event stops without an external request. Limited retries persist only the sanitized snapshot. Unreadable snapshots fail before sending rather than becoming an unknown provider result.

## Configuration gates

See dev/config.md, test/config.md and prod/config.md. These are instructions, not execution records. Read-only preflight found no Dataset on WABA2236003067329804 and no whatsapp_business_manage_events permission on its current Token. Sending chat messages does not prove conversion connectivity.

A genuine ad-origin test remains pending: the user currently has no CTWA ad for the new number. Synthetic click IDs and mocked API receipts cannot prove Meta reception, Processed, or ad-level Purchase/value attribution. Real sends, permissions, Dataset connections and ad changes each require separate authorization.

## Acceptance and rollback

Test captured referral, confirmed contact, intent, customer/opportunity, order, partial/full finance and CAPI. Include repeat/concurrent submissions, shared Lead claims, overpayment, transaction rollback, forwarded links, contact mismatch, identity conflict, expiry and target rotation. Report API acceptance, Processed and advertising attribution separately. Windows and Linux native execution remain unverified.

Restore the previous application artifact and its matching source if needed. Retain all database/business records and do not restore old pending deliveries. If configuration is changed later, preserve its encrypted backup and review rollback separately. This release does not change any existing connection, ad group or sending mode.
