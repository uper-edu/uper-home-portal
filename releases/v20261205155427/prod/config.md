# Production Meta Dataset collection settings

Target: UPER-CRM-PRODUCT-DATASET, ID 1137126925705823. This records the earlier authorized manual adjustment in Events Manager > Settings. No environment variables were added. The values below are historical saved values, not a new live read-back.

| Setting | Before the adjustment | Saved at the adjustment |
| --- | --- | --- |
| Automatically include more detailed page and product info | On | Off |
| Advanced matching: Email, Website events | On | On |
| Advanced matching: Phone number, Website events | On | On |
| Advanced matching: First and last name, Website events | On | Off |
| Advanced matching: Gender, Website events | On | Off |
| Advanced matching: City, State, ZIP/Postal Code, Website events | On | Off |
| Advanced matching: Country, Website events | On | Off |
| Advanced matching: Date of birth, Website events | On | Off |
| Advanced matching: External id, Website events | On | Off |

The original configuration record states that the advanced matching master setting remained On, App Events matching remained Off, and automatic events remained Off. Existing Pixel, direct CRM CAPI, Conversions API with Meta, first-party cookies, domain allowlist and ad account association were preserved. No credentials or ad sets were changed; no events were sent.

These settings control browser automatic field detection. They neither remove existing data nor disable CRM-generated contact hashes, fbc/fbp or external_id. Allowing an email/phone field does not verify its owner; the website business flow must still distinguish the submitting contact from the learner or employee.

Historical verification: Settings was reloaded and the saved fields were read back. The existing private summary, dated `2026-12-05T22:54:52.560Z`, records page/product details Off, automatic advanced matching On, website email/phone On, the other six website fields Off, and no changes to App Events or automatic events. This documentation review checked that summary; it did not reopen Meta, change a setting or send an event. Detailed private evidence is not included in this directory.

Rollback requires separate authorization: restore only the seven changed values to their previous On state. Preserve email/phone, connections, credentials and ad sets. No SQL, application rollback, token generation, reconnect or historical event replay is needed.
