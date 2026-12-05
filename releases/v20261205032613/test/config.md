# test: enrollment operational group notices

Manual SQL adds three enabled group policies using the uniquely identified existing system group. Existing group mode, credentials, limits, rules, users and history remain unchanged. Review the group membership/destination before execution. New policy language is English; edit each policy in CRM → Sales operations → Notifications for future events. No new environment variables or credentials.

Default destination uses the database group ID, not a hard-coded Webhook. A live destination may deliver future business notices after the new application starts. This file does not authorize execution or external sending.
