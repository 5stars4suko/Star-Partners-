# Star Partners v1.12.9 — Remote developer settings
Deploy over 1.12.8 with existing Railway variables and PostgreSQL. A developer_settings_audit table is created at startup; no existing data is removed.

## Use
1. Ensure your Discord user ID is listed in the deployment operator's existing comma-separated DEVELOPER_IDS environment variable. Do not use a role ID, and do not share access with untrusted users.
2. In a server where Star Partners is installed, run /dev settings server:<target Discord server ID>. You can also select settings in /dev panel.
3. Choose a section, then a setting. Enter the new value and a reason for the change.
4. Use Recent Audit to view recent remote edits, Refresh to reload settings, or Close to invalidate your panel.

The target must be registered and the bot must be present. You do not need Manage Server in the target guild. Only configured developers can open or use the private panel. Every interaction rechecks the developer ID and the initiating user's session; panels expire after ten minutes, and edits use one-use modal tokens. The audit records the actor, target, field, before/after values, reason and timestamp atomically with the setting update. Existing ordinary server settings permissions are unchanged.

## Sections
- Partnerships: mode, minimum member count, default ping, advertisement, invite, embed/plain format, leave removal, cooldown, announcements.
- Channels & Tickets: advertisement channel, private request/log channels, private ticket category, ticket staff role, ticket log channel. Enter target guild channel/role IDs; optional log/request channels may be cleared with none. The bot validates its own required permissions and private channel constraints. This does not create channels, rewrite existing Discord role permissions or republish ticket panels; the guild's normal setup remains required.
- Star Scout: discovery enabled, interval, SMP type, keyword, min/max members, built-in sources, add/remove custom websites. Scout setup and Premium remain required; website sources follow the existing validation and limits.
- AI AutoReview: enabled, requirements and ping brackets. Premium and configured Cloudflare credentials remain required. Manual mode continues to bypass AI.

This is bot configuration access, not general Discord administration: it cannot read messages, change server permissions or grant developer privileges. /dev settings does not perform Premium grants or bypass Premium. Existing grant/revoke commands remain separate. No API tokens are exposed in the panel.

Local syntax and unit tests pass; live Discord/PostgreSQL and interaction testing requires deployment.
