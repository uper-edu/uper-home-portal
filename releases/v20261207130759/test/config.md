# test CTWA attribution configuration

Use existing System integration pages and encrypted database credentials. No new business environment variables.

1. Confirm the exact Business, App, WABA and Phone number ID for this environment. Reuse the existing App/system user; create no new account.
2. Read WABA Dataset and Token permissions. Messaging access alone is insufficient; whatsapp_business_manage_events must be confirmed. Missing permission, credential generation or a connection change requires explicit approval of the exact target. Update only Access Token; retain App Secret and Verify Token. Pause at credential pages for the owner to copy.
3. Verify supported Meta association workflow. Website and messaging settings must point to the same correct environment Dataset before CTWA matching is included. A locally typed ID does not establish the Meta connection. If Meta requires another/new object, report before creating it.
4. DEV/TEST target: 1636263164937261. Production target: 1137126925705823. Do not mix them. Test code must match the current test session. Production has no test code and receives no fictional business event.
5. Mock development needs no real Token. Real sending, permission expansion, connection/configuration saving and mode changes are separately authorized.
6. Preserve customers, staff, permissions, financial facts and history; never backfill old conversions. Real attribution acceptance requires an actual CTWA ad click, contact/order/full verification, Meta receipt/Processed and Ads Manager ad-level Purchase/value confirmation.

No test configuration was changed by preparing this document. Production is deployed by its designated operator and requires independent authorization.
