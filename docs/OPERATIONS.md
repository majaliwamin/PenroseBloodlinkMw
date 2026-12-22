# Operations and deployment notes

This repository is a DEMO application, not an approved clinical, aviation or medical-device system. Deployment hardening does not enable real transport, blood release or flight control.

## Database backups

The repository includes `scripts/backup.py` for consistent SQLite copies and PostgreSQL `pg_dump` archives. Configure `DATABASE_URL`, `BACKUP_DIRECTORY`, and—for PostgreSQL—a protected libpq service name in `PGSERVICE`. Keep credentials in protected `pg_service.conf`/`.pgpass`; do not put passwords in command arguments. Set `BACKUP_RETENTION_DAYS` only after selecting the organization's retention period; if omitted, the script does not delete old backups.

The `deploy/systemd/` files provide a daily 02:15 UTC timer template. After adjusting `User`, `WorkingDirectory`, `ExecStart`, and a root-readable `/etc/penrose/backup.env`, an operator can install and enable it:

```sh
sudo cp deploy/systemd/penrose-backup.service /etc/systemd/system/
sudo cp deploy/systemd/penrose-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now penrose-backup.timer
sudo systemctl start penrose-backup.service
sudo systemctl status penrose-backup.timer
```

For PostgreSQL, verify restores periodically in an isolated environment:

```sh
pg_restore --list bloodlinkmw-YYYYMMDDTHHMMSSffffffZ.dump
# Restore only into an explicitly selected, isolated target:
pg_restore --clean --if-exists --dbname=service=bloodlinkmw-restore bloodlinkmw-YYYYMMDDTHHMMSSffffffZ.dump
```

For local SQLite demo deployments, the script uses SQLite's online backup API and may run while the app is active. The Compose deployment persists the SQLite file in the `app_data` named volume. Do not treat demo records as clinical records or retain them as such.

The timer schedules backup creation; encryption-at-rest and restore automation are not provided. Configure encrypted, access-controlled backup storage at the infrastructure layer and test recovery before any shared deployment. Backup files are created with owner-only permissions, but this does not replace encryption.

## Security boundaries

- Set `BLOODLINK_SECRET` to a unique random value of at least 32 characters and configure explicit `CORS_ORIGINS`.
- Startup refuses the known demo signing secret in every authenticated mode (local and OIDC), and also refuses a short secret. PostgreSQL deployments must set an explicit `CORS_ORIGINS`.
- For organization sign-in, set `AUTH_MODE=oidc`, `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, and `OIDC_REDIRECT_URI`. Register the exact configured redirect URI with the provider and keep the client secret outside source control. The provider must support standard OIDC discovery and authorization-code flow. HTTPS is required except for localhost development.
- For initial setup, temporarily keep `AUTH_MODE=local` on a private/trusted network, configure the complete OIDC provider settings, and use the admin UI to link the administrator's existing account with the provider's stable `sub` claim. Then switch to `AUTH_MODE=oidc` and restart. Rotate demo credentials and avoid exposing local mode publicly. No automatic account creation or email-based account matching occurs. Unlinking also revokes existing sessions for that account. Demo reset is disabled in OIDC mode to prevent losing all account links.
- OIDC sessions use a short-lived signed state cookie, an HttpOnly application-session cookie, and a separate CSRF token cookie/header for write requests. `AUTH_MODE=oidc` disables password login, bearer-token login, and demo-account discovery. Set `OIDC_COOKIE_SECURE=false` only for localhost development.
- Failed-login windows are stored in the database with a keyed hash of the client IP. When deployed behind a proxy, configure trusted-proxy handling at the ingress and do not accept arbitrary client-supplied forwarding headers.
- `/api/admin/audit/integrity` verifies the hash chain for signed audit entries. It detects record edits/deletions relative to the chain head, but cannot protect against a database administrator who can rewrite the complete chain and head. Export audit records to independently controlled, append-only storage for stronger evidence.
- The DEMO reset intentionally wipes DEMO audit entries and resets their chain head; it is not an immutable retention system.
- OIDC provides identity federation, but provider-side MFA policy, device/session management, external audit archiving, and clinical/aviation approvals remain deployment responsibilities. This software remains DEMO-only; do not expose local demo accounts on a public network.

## Health and logs

- `/api/health` reports service and safety flags.
- `/api/ready` checks database connectivity and is suitable for readiness probes.
- HTTP logs include method, path, status, duration and a request ID. Avoid adding credentials or patient-identifying data to log fields.
