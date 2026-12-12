# V3 prod configuration

- No new environment variables, credentials, asset permissions or external connections.
- Preserve existing WhatsApp/Meta/SMTP/Lark/GA modes and credentials.
- Consultation service delivery uses database-managed settings and safe simulation defaults until explicitly configured.
- No automatic historical qualification, customer migration, subscription enrollment or message replay.
- Apply the reviewed SQL manually before loading code that requires the new tables. Application startup is read-only.
