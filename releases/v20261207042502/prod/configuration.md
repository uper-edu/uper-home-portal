# Reception V4 configuration

No new environment variables or credentials. Optional `portal_settings` key `reception_v1:<environment>` contains `claimSeconds`, `webReplySeconds`, `whatsappReplySeconds`. Defaults 60/120/180 seconds; captured per request, never retroactively reset. Existing account scope and WhatsApp mode apply. No external escalation is enabled.
