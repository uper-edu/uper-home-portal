# prod: enrollment operational group notices

Manual SQL adds three enabled group policies using the uniquely identified existing system group. Existing group mode, credentials, limits, rules, users and history remain unchanged. Review the group membership/destination before execution. New policy language is English; edit each policy in CRM → Sales operations → Notifications for future events. No new environment variables or credentials.

Default destination uses the database group ID, not a hard-coded Webhook. A live destination may deliver future business notices after the new application starts. This file does not authorize execution or external sending.

## Approved legacy-route cleanup

Four inbound events (`lead.created`, `handoff.requested`, `booking.requested`, `enrollment.requested`) select the existing `lark-group-default`; retain their in-app and personal options. Remove group delivery from assessment completion, reopened consultations, first-contact overdue and AI failure, retaining their in-app/personal options. Notification failure remains in-app only. Clear dormant group/groupIds from these five and `conversation.updated`. Keep all rule statuses, recipients, scopes, cadence, credentials, channel modes and environment business-delivery gate unchanged.

Use the authorized policy editor/API with expected versions and receipts, or manually execute `v20261205053208_notification_routes.sql` as the guarded alternative. Do not execute SQL as part of startup or deployment. Existing custom destinations are not automatically remapped. No policy/history deletion or old-event replay.
