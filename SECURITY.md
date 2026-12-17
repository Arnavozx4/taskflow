# Security model

All signed-in users have the same privileges over their own records. No shared lists or administrator role exist. The authenticated owner is derived exclusively from the server-side session. Update and delete match owner, UUID and version atomically. Missing, inaccessible and stale tasks have the same conflict response.

- Passwords use asynchronous Node scrypt with N=131072, r=8, p=1, random 16-byte salts and a 64-byte derived key. Login compares fixed-length buffers in constant time and performs a dummy derivation for missing accounts.
- Sessions use 32 random bytes. Only SHA-256 digests are persisted. Cookies are HttpOnly, SameSite Strict and scoped to /. HTTPS enables Secure and the __Host- prefix. Sessions expire after seven days, are replaced on authentication and removed on logout. Expired rows are cleaned at subsequent sign-ins.
- Writes require exact configured Origin and application/json. No cross-origin access is enabled. Keep the app on a dedicated origin. Local HTTP is for development only.
- Zod rejects unknown fields and invalid types. SQL values are bound parameters. Sort and status SQL fragments come from fixed maps. React renders task data as text. Helmet provides CSP, anti-framing and other browser headers. Passwords and request bodies are excluded from app error logs.
- JSON is limited to 32 KiB. IP limits are 180 API requests/minute and 10 authentication attempts/15 minutes. At most two password derivations run concurrently per process.

## Remaining exposure

Registration reveals whether a username is taken. There is no password reset, MFA, bot challenge or account recovery. Add abuse monitoring before broad public signup. Memory rate limits reset on restart and are not shared between replicas. Use shared counters for scaling. The app role can access all users' rows, so a compromised application remains a database risk. Consider PostgreSQL row-level security as defense in depth. Task text is readable by database operators. Use encrypted storage, backups and restricted access. No independent penetration test or production infrastructure audit has been performed.

Never commit .env files or real task exports. If credentials leak, rotate database credentials and invalidate affected sessions. Run npm audit on lockfile changes, review advisories and retest upgrades. Report security issues privately to the repository owner with redacted reproduction details.
