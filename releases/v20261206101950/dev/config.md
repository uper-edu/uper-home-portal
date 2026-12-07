# WhatsApp dev configuration

Manual SQL first, then application startup. No new environment variables.

- Default: simulation; no credentials, numbers or dataset are seeded.
- System settings → Integrations → WhatsApp: company business/App/WABA/phone IDs.
- Access Token, App Secret and Verify Token use encrypted credential management. Never commit secrets.
- Use the official test number or a separately authorised dedicated business number. Test delivery requires explicitly allowed recipients; live mode is rejected.
- Public HTTPS webhook: /api/integrations/whatsapp/webhook. Raw-body POST signature validation and GET verification.
- Verify the WABA-associated CAPI Dataset and event permissions separately; website Dataset and ad groups stay unchanged.
- Template sync reads approved utility templates; it does not create or send templates.
- Changes never replay cancelled or unknown messages.

- Facebook Page ID: no-click messaging CAPI requires page_id plus eligible contact hashes; missing data produces a local suppressed diagnostic.
- Templates: manually refresh a complete approved-template snapshot from the integration page. No template creation or message is sent by refresh.
- Website sends remain separate; never reuse a website Token without verifying WhatsApp permissions.
