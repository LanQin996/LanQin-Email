# <img src="./apps/web/src/assets/lanqin.svg" width="32" height="32" alt=""> LanQin Email

[![English](https://img.shields.io/badge/English-README-blue)](./README.md)
[![简体中文](https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-README-green)](./README.zh-CN.md)

![Go](https://img.shields.io/badge/Go-1.27+-00ADD8?logo=go)
![React](https://img.shields.io/badge/React-18.3-61DAFB?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript)
![SQLite](https://img.shields.io/badge/SQLite-003B57?logo=sqlite)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker)
![Postfix](https://img.shields.io/badge/Postfix-5E3C2B?logo=maildotru)
![Dovecot](https://img.shields.io/badge/Dovecot-4B8BBE)
![Rspamd](https://img.shields.io/badge/Rspamd-FFD045)

LanQin Email is self-hosted webmail with a React and TypeScript client, a Go API, and a mail stack built on Postfix, Dovecot, and Rspamd. Use SQLite by default or deploy with PostgreSQL or MySQL.

[Quick start](#quick-start) · [Spam filtering](#spam-filtering) · [Deployment](./deploy/README.md) · [React themes](#react-themes) · [Open API](./docs/API.md) · [Encrypted backups](./docs/backup.md) · [Verification](#development-and-verification)

Community: [Telegram group](https://t.me/+EhII7MSyi3QwNDQ5)

**Repository move:** The project now lives at [LanQinTech/LanQin-Email](https://github.com/LanQinTech/LanQin-Email). Old GitHub links redirect. If your clone uses the former HTTPS URL, run `git remote set-url origin https://github.com/LanQinTech/LanQin-Email.git`. Existing Docker installs can keep their image names and `.env`; [check the image tags](./deploy/README.md#ghcr-镜像权限) before upgrading.

## Features

- **Announcements**: Super admins can draft, pin and publish plain-text announcements. Sign-in and registration pages show only explicitly public notices. Optional local email delivery sends at most one copy per eligible account. [Delivery rules](./docs/API.md#site-announcements)
- **Webmail client**: multiple mailbox switching, folders, reading and composing messages, drafts, scheduled sending, attachments, search, labels, stars, move/delete, read/unread status.
- **Attachment previews**: view images and multi-page PDFs in your browser. Enter a password to open an encrypted PDF. Files over 25 MB and unsupported formats remain available for download. Attachments are not sent to a third-party viewer.
- **Sender avatars**: match brand icons to DKIM-verified sender domains. Super admins can upload custom icons, including static SVGs, or enable website icon caching under **System settings → Appearance & themes → Sender avatars**. Automatic website icon fetching is off by default.
- **Mailbox enhancements**: contacts, signatures, inbox rules (including automatic forwarding after delivery), sender blacklist, mail statistics, archive read messages, empty Trash/Spam.
- **Multi-domain / multi-mailbox**: domain management, DKIM key generation, DNS record display and checks, mailbox accounts, address aliases (delivery redirection, not inbox auto-forwarding), catch-all toggle.
- **Accounts and permissions**: email/password login, Linux.do OAuth2 SSO, session management (changing the password revokes other sessions; an administrator password reset revokes every session and disables that user's API tokens), TOTP two-factor authentication (disabling it requires the current password), Cloudflare Turnstile, user self-service mailbox requests, permission groups/RBAC with per-group quotas for attachment size, send rate, and mailbox count.
- **Mailbox access**: switch between local mailboxes, read-only shares and external IMAP accounts. External accounts can use local synchronization or direct remote access.
- **Admin panel**: manage users, permissions, domains, mailboxes, aliases, messages, system settings and email templates. Preview and apply different React themes to webmail and administration.
- **Mail service stack**: Postfix delivery, Rspamd scoring and DKIM signing, Dovecot Sieve filing, IMAP/POP3 access, and Maildir synchronization with the configured database.
- **Deployment friendly**: default all-in-one single container, plus a multi-container stack for debugging Postfix/Dovecot/Rspamd.

## Spam filtering

Starting with [v1.7.1](./.github/release-notes/v1.7.1.md), the bundled mail stack sorts new inbound mail at delivery. It does not rescan existing messages or change how external IMAP servers classify mail. These defaults apply when no sender list or personal rule overrides delivery:

| Score | Folder | Message warning |
| --- | --- | --- |
| Below 4 | Inbox | None |
| 4 to below 6 | Inbox | Suspicious message |
| 6 to below 15 | Spam | Spam |
| 15 or higher | Spam | High-risk message |

**Want to see the images?** Suspicious messages and mail in Spam block remote images by default. Choose **Show images once** above the message body to load supported images through the built-in proxy. Reopening the message blocks images again. No extra proxy or allowlist entry is needed. Tracking identifiers can still tell the sender you opened the message. Ordinary messages also let you load HTTP images on demand.

**False positive?** Choose **Not spam** to move the message back to Inbox without training the classifier. Mail delivered directly to Spam does not trigger personal rule forwarding or Telegram notifications.

**Super admins** can view current folder counts, adjust the filing threshold, and manage email and domain lists under **System settings → Anti-spam**. Blocklist entries take priority. Allowlist entries also require a DMARC pass. On the official Debian all-in-one image, enable **Manual Bayesian training** (off by default) to teach the classifier from local messages in **All mail** without moving them. Split deployments do not support manual training.

> If Rspamd is unavailable, Postfix still accepts mail by default, but scanning, list matching, and automatic spam filing may not run. See the [configuration and verification guide](./deploy/README.md#本地收件反垃圾) (Chinese).

## UI Preview

| Webmail reading and list | Compose · rich-text toolbar |
| --- | --- |
| ![Webmail reading and list](./docs/screenshots/mail-preview.png) | ![Compose rich-text toolbar](./docs/screenshots/compose-preview.png) |
| Switch mailboxes, folders, search, labels, stars, and message reading panel. | Rich-text toolbar supports fonts, headings, bold, italic, underline, colors, highlights, lists, alignment, quotes, code blocks, attachments, emoji, and scheduled sending. |
| Admin panel · system overview | Third-party client configuration |
| ![Admin panel system overview](./docs/screenshots/admin-preview.png) | ![Third-party client configuration](./docs/screenshots/client-preview.png) |
| Manage users, permission groups, domains, mailboxes, aliases, system settings, and send audits. | View IMAP / POP3 / SMTP servers, ports, security modes, and account information in one place. |

## React themes

[Use the GitHub template](https://github.com/LanQin996/LanQin-Email-Theme-Starter/generate) · [Theme submission](https://github.com/LanQin996/LanQin-Email-Themes/issues/new?template=submit-theme.yml) · [Review policy](https://github.com/LanQin996/LanQin-Email-Themes/blob/main/REVIEW_POLICY.md)

The template includes a React studio and a signed release workflow. Submit each version for review. A merge is not publication: the version must appear in a signed catalog. [First catalog: market-1798461019](https://github.com/LanQin996/LanQin-Email-Themes/releases/tag/market-1798461019).

**For your account:** In **Personal settings → Account profile → Appearance → Mailbox theme**, follow the site default or choose Classic, Workbench, Minimal inbox, Ink or a signed theme made available by a super admin. Click **Save theme**. Save any drafts, then reload. It affects only your signed-in mailbox and profile, not sign-in, registration, administration or other accounts. If your choice becomes unavailable, you follow the site default. Open `/profile?layout=classic` for temporary recovery.

**For the site:** In **System settings → Appearance & themes → Theme center**, preview and apply defaults separately for webmail and administration. Minimal inbox is front-only. After verifying a publisher’s key and configuring `LANQIN_THEME_PUBLIC_KEYS` on the API, a super admin can upload a signed ZIP or install it from a public GitHub Release. Installation neither applies the theme nor makes it selectable. Enable **Allow users to select** for each reviewed front-end package separately. [Administration and recovery (中文)](./docs/layouts.md)

**Theme center → Theme marketplace (v1.6.0):** Preview Folio (纸序, webmail and admin) and Grove (青屿, webmail only). The API bundles and verifies both. Super admins can install them offline, then apply or roll back a version manually.

**Community themes:** The API trusts the official catalog key by default. Only a super admin clicking **Sync community catalog** fetches the index. Turning off **Allow marketplace and GitHub connections** blocks sync, downloads and update checks, not the verified cache or installed themes. It does **not** revoke packages. [Trust settings and recovery](docs/themes.en.md#theme-marketplace).

**Building a theme?** Download `LanQin-React-Theme-Starter-<tag>.zip` from the matching GitHub Release and extract it. This is a development project with a frozen `pnpm-lock.yaml`, **not** a theme to upload. With Node.js 24 LTS and pnpm 10.34.10, run the last two commands in the folder containing `package.json`. Alternatively, run all four from the repository root to generate a sibling project:

```sh
pnpm --dir apps/web run create:theme ../../../my-lanqin-theme
cd ../my-lanqin-theme
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL printed by Vite. Start with **Component library → front.reader**, or edit `src/themes/ink/views.tsx`. The SDK supplies the existing mail controls. Ship reviewed source in the Web build or generate a separate signed ZIP.

**Upgrading to v1.5.0:** The profile page no longer needs a separate `profile-*.js` download after switching themes. Deploy matching Web and API versions and update the proxy rules. Before downgrading, restore built-in defaults and withdraw ZIP choices. See the developer guide for cache and rollback steps.

[Developer guide](./docs/themes.en.md) · [中文开发指南](./docs/themes.md) · [Component reference (中文)](./apps/web/scripts/theme-starter/COMPONENTS.md) · [Ink source](./apps/web/src/themes/ink/)

## Repository Structure

```text
.
├── apps/api              # Go API, database support and mail processing
├── apps/web              # React/Vite webmail, admin UI, theme SDK and starter
├── deploy                # Compose files, image builds and mail service configuration
├── docs                  # API, deployment, theme and backup guides
└── .github/workflows     # CI and release workflows
```

## Requirements

### Development

- API: Go 1.27.5 or later (see [go.mod](./apps/api/go.mod)).
- Web and theme studio: Node.js 24 LTS and pnpm 10.34.10. The standalone theme build also uses the system `tar` command.

### Deployment

- Docker Engine
- Docker Compose v2
- A resolvable mail domain, plus available ports such as 25 / 465 / 587 / 993 / 995

> Public email sending and receiving also requires correct MX, domain SPF, HELO-host SPF, DKIM, and DMARC records, and you should confirm that your cloud provider does not block SMTP ports.

## Quick Start

### Local Development

Backend:

```bash
cd apps/api
go mod download
go test ./...
go run ./cmd/server
```

Frontend (new terminal):

```bash
cd apps/web
corepack enable
corepack prepare pnpm@10.34.10 --activate
pnpm install
pnpm run dev
```

Open:

- Web: `http://localhost:5173`
- API: `http://localhost:8080`

The default admin email is `admin@lanqin.local`. For development, explicitly set `LANQIN_ADMIN_PASSWORD`; if it is not set, the backend generates a random password on first startup and prints it to the logs.

### Docker Deployment (single container)

> **Upgrading to v1.7.0?** Back up configuration, the database, attachments, Maildir, and DKIM keys. Pause new traffic and drain the Postfix queue before recreating containers. For split deployments, update Compose and all six images together. Do not upgrade Dovecot first. The API now mounts Maildir read-write to restore messages. Review the [upgrade and rollback guide](./deploy/README.md#升级验收与回滚) (Chinese) before proceeding.

A server only needs the Compose files and configuration under `deploy/`; building from source is not required:

```bash
cd deploy
# First setup only. Keep an existing configuration.
if [ ! -e .env ]; then cp .env.example .env; fi
# Edit .env: domain, public URL, admin email, admin password, etc.
docker compose pull
docker compose up -d
```

Common commands:

```bash
# View logs
docker compose logs -f lanqin-email

# Pull the latest image and restart
docker compose pull
docker compose up -d

# Stop services
docker compose down
```

To build the image locally from the full source repository:

```bash
cd deploy
if [ ! -e .env ]; then cp .env.example .env; fi
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

See [`deploy/README.md`](./deploy/README.md) for more deployment details.

### Deployment Without Docker (Full Mail Service)

The API, Nginx, Postfix, Dovecot, and Rspamd can run on the host. The [native deployment guide](./docs/native-deployment.md) (Chinese) covers Debian 12 / SQLite, builds, systemd, permissions, TLS renewal, DNS, delivery checks, and rollback. It has not yet been validated end to end on a real Linux host; running only the API and frontend does not establish a public mail service.

## First Deployment Checklist

1. Edit `deploy/.env`: at minimum, change `LANQIN_PUBLIC_HOSTNAME`, `LANQIN_PUBLIC_BASE_URL`, `LANQIN_ADMIN_EMAIL`, and `LANQIN_ADMIN_PASSWORD`.
2. In production, mount real TLS certificates and set `LANQIN_TLS_CERT_FILE` / `LANQIN_TLS_KEY_FILE`.
3. Log in to the admin panel and add your mail domain.
4. Copy and configure MX, SPF, DKIM, and DMARC records from domain management, then run the DNS check.
5. Create mailbox accounts, address aliases, or permission groups; enable registration, 2FA, Turnstile, and self-service mailbox requests as needed. Address aliases redirect delivery; configure post-delivery automatic forwarding under Profile > Inbox Rules after verifying the destination address by email code. The inbox copy is retained, while historical, auto-generated, and previously auto-forwarded messages are not forwarded again.
6. Use the admin SMTP test and Webmail send/receive tests to confirm the full path works.

## Linux.do SSO

Linux.do SSO is disabled by default and is configured in **Admin > System Settings > Security**:

1. Visit [Connect.Linux.Do](https://connect.linux.do/) and choose **My Application Access > Apply for New Access**.
2. Set the callback URL to `https://your-lanqin-host/api/auth/linuxdo/callback`. It must exactly match the read-only callback URL shown in LanQin.
3. Copy the issued Client ID and Client Secret into LanQin, then enable Linux.do login. The Client Secret is never returned to the browser; leaving the field blank on later saves preserves its current value.
4. Optionally enable Linux.do registration independently of normal open registration. New users must choose an active local mail domain and prefix, then set a local password. Turnstile still applies when enabled.

Existing users must sign in with their local account before linking Linux.do under **Profile > Account**. LanQin binds only the immutable Linux.do `id`; it never matches accounts by username or email prefix. Local passwords remain usable, and users with TOTP enabled must still complete TOTP during SSO login and link/unlink operations. Disabling SSO hides the login entry but does not delete existing bindings.

Production SSO requires a valid HTTPS `LANQIN_PUBLIC_BASE_URL`. LanQin uses the fixed official OAuth endpoints and requests only the `user` scope.

## Invitation Registration

Invitation registration is configured in **Admin > System Settings > Security**. When public registration is disabled but invitation registration is enabled, users must enter a valid invitation code. Administrators can create a custom code or let LanQin generate one, set its maximum number of uses, view and copy the full code later, monitor remaining uses, and delete it. Successful registration and use-count updates are committed in one database transaction. Linux.do registration remains controlled by its separate switch.

Each code may also be bound to a permission group: anyone registering with it joins that group automatically, which is how you hand out different capabilities without editing each new account. Leaving the selection empty grants only the regular user group, matching the previous behaviour. The super administrator group can never be bound. Because a code that grants a permission group is an authorization tool rather than a settings tweak, **managing invitation codes now requires an actual super administrator** — the `admin.settings.update` permission is no longer sufficient.

If the bound group is deleted before the code is used, registration fails with a clear error instead of silently falling back to the default group, and the code is not consumed.

## Linux.do Registration Groups

When Linux.do registration is enabled, you may select a permission group that every Linux.do sign-up joins. Unlike invitation codes, a group that has been deleted is skipped with a warning rather than blocking sign-up, because this setting is static and easy to leave stale.

## Permission Group Quotas

Every permission group carries a quota set, edited in **Admin > Permission Groups**: attachment size, SMTP recipients per day and messages per minute, IMAP and POP3 commands per minute, the number of mailboxes a user may create, and how many mailboxes they may create per day. **`0` means unlimited** for every one of these fields. A user who belongs to several groups receives the most generous value of each field.

The daily SMTP allowance is charged **per recipient**, so one message addressed to 10 people costs 10; the per-minute allowance still counts **messages**, since its job is to throttle request rate. A single message carries at most 100 recipients across To/CC/BCC after deduplication and at most 20 attachments, and the attachment size limit applies to each attachment individually.

The mailbox quota counts **every mailbox ever created** for the user, including mailboxes that were later deleted, so deleting a mailbox does not hand the allowance back. This is what prevents a user from cycling create and delete to exceed the limit. Self-service requests under **Profile > Mailboxes** are refused once the limit is reached; mailboxes created by an administrator or through the Open API are allowed past it but still count towards the total. The default allowance for regular users is 3 mailboxes.

The per-day limit applies on top of the total, so both must pass. It uses a rolling 24 hour window rather than a calendar day, which stops one mailbox at 23:59 and another at 00:01 from defeating a limit of one per day. **Unused allowance does not accumulate**: skipping a day never grants two the next day. The default is 1 per day, so an upgraded deployment starts enforcing it immediately; set it to `0` to restore the previous unlimited behaviour.

## Key Environment Variables

See [`deploy/.env.example`](./deploy/.env.example) for the full configuration. Common variables:

| Variable | Description | Default / Example |
|------|------|-----------|
| `LANQIN_IMAGE` | All-in-one image | `ghcr.io/lanqin996/lanqin-email:latest` |
| `LANQIN_PUBLIC_HOSTNAME` | Mail server hostname; affects Postfix/DNS display/links | `mail.example.com` |
| `LANQIN_PUBLIC_BASE_URL` | Public Webmail URL | `https://mail.example.com` |
| `LANQIN_ADMIN_EMAIL` | Initial admin email | `admin@example.com` |
| `LANQIN_ADMIN_PASSWORD` | Initial admin password; must be changed in production | `ChangeMe123!` |
| `LANQIN_DB_DRIVER` | API database driver: `sqlite`, `mysql`, or `postgres` | `sqlite` |
| `LANQIN_DATABASE_URL` | MySQL DSN or PostgreSQL URL; required for external databases | Empty |
| `LANQIN_DB_PATH` | SQLite database path | `/data/lanqin.db` |
| `LANQIN_ALLOW_INSECURE_HTTP` | Allow non-HTTPS cookies; useful for local debugging. Also gates the localhost CORS allowance | `false` |
| `LANQIN_TRUSTED_PROXY_COUNT` | Number of trusted reverse proxies in front of the API. `0` ignores forwarding headers and uses the TCP peer address; the bundled Compose setup puts Nginx in front, so it sets `1` | `0` |
| `LANQIN_OPEN_REGISTRATION` | Enable public registration | `false` |
| `LANQIN_THEME_MARKET_ENABLED` | Allow super admins to enable remote theme operations. False or invalid values force them off. | `true` |
| `LANQIN_THEME_CATALOG_PUBLIC_KEY` | Blank trusts the official catalog key. Supply one Ed25519 public key (base64 SPKI DER) to replace it, or `off` to disable the catalog and installed community modules. | Blank |
| `LANQIN_THEME_PUBLIC_KEYS` | Independent trusted publisher keys for manual ZIP and GitHub installations (comma-separated) | Blank |
| `LANQIN_TWO_FACTOR_ENABLED` | Global 2FA feature toggle | `false` |
| `LANQIN_TURNSTILE_ENABLED` | Enable Turnstile | `false` |
| `LANQIN_SMTP_HOST` / `LANQIN_SMTP_PORT` | Webmail outbound SMTP | `127.0.0.1` / `25` |
| `LANQIN_MAILDIR_ROOT` | Maildir root directory | `/var/mail/vhosts` |
| `LANQIN_MAILDIR_SCAN_SECONDS` | Maildir incoming-message scan interval in seconds | `5` |
| `LANQIN_LOCAL_SPAM_HEADERS` | Read local scores for message warnings. Disabling this does not disable delivery-time filing. | `true` for bundled and split deployments, `false` for a standalone API |
| `LANQIN_SPAM_LEARNING` | Manual training starts off with `auto` and on with `true`. Both honor the saved admin setting. `false` forces training off. | `auto` with the bundled Debian all-in-one classifier |
| `LANQIN_CATCH_ALL_ENABLED` | Whether unregistered recipient addresses go into all messages | `false` |
| `LANQIN_USER_MAILBOX_APPLY_ENABLED` | Allow users to request mailboxes by themselves | `false` |
| `LANQIN_EXTERNAL_IMAP_ENABLED` | Enable external IMAP access; also configurable in Admin > System Settings > External IMAP | `false` |
| `LANQIN_EXTERNAL_IMAP_SECRET_KEY` | Encryption key for external IMAP passwords; required before enabling access; also configurable in admin | Random long string |
| `LANQIN_EXTERNAL_IMAP_SYNC_SECONDS` | Sync interval for external IMAP local-storage mode; also configurable in admin | `300` |
| `LANQIN_EXTERNAL_IMAP_ALLOW_PRIVATE_HOSTS` | Allow external IMAP to connect to private/localhost hosts; also configurable in admin | `false` |
| `LANQIN_EXTERNAL_IMAP_GMAIL_CLIENT_ID` / `LANQIN_EXTERNAL_IMAP_GMAIL_CLIENT_SECRET` | Gmail external IMAP OAuth2; callback is `/api/external-imap-oauth/gmail/callback` | Empty |
| `LANQIN_EXTERNAL_IMAP_OUTLOOK_CLIENT_ID` / `LANQIN_EXTERNAL_IMAP_OUTLOOK_CLIENT_SECRET` | Microsoft 365 / Outlook external IMAP OAuth2; callback is `/api/external-imap-oauth/outlook/callback` | Empty |
| `LANQIN_NOTIFICATION_SECRET_KEY` | Master key used to encrypt each user's Telegram Bot Token; required for Telegram rule actions. Also encrypts TOTP two-factor seeds | Random long string |
| `LANQIN_AUTH_POLICY_SECRET` | Shared secret for the endpoint Dovecot queries for IMAP/POP3 rate limits. Only needed when API port 8080 is exposed directly | Empty |

This key is generated by the deployment operator; Telegram does not issue it. For example, use the cryptographically secure PowerShell command `$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Fill($b); [Convert]::ToBase64String($b)` or `openssl rand -base64 32`, place it in the deployment `.env`, and restart the API. It is an encryption root key and is intentionally not stored through the admin UI. Back it up securely: changing or losing it makes existing Bot Tokens undecryptable and invalidates encrypted TOTP seeds. Seeds written before the key was configured stay in plaintext and keep working; an administrator can rebind an affected user through **Admin > Users > Reset two-factor authentication**, which also ends that user's sessions and disables their API tokens.

## Architecture

The all-in-one deployment supports SQLite, MySQL 8.4, and PostgreSQL 16. SQLite remains the default. Add one database override to the base Compose file when selecting MySQL or PostgreSQL. Existing SQLite data is not migrated automatically.

```bash
# SQLite (default)
docker compose --env-file deploy/.env -f deploy/docker-compose.yml up -d

# MySQL 8.4
docker compose --env-file deploy/.env -f deploy/docker-compose.yml -f deploy/docker-compose.mysql.yml up -d

# PostgreSQL 16
docker compose --env-file deploy/.env -f deploy/docker-compose.yml -f deploy/docker-compose.postgres.yml up -d
```

Each variant keeps Nginx, the API, Postfix, Dovecot, and Rspamd in the existing `lanqin-email` container and adds only one database container. See `deploy/.env.example` for the required passwords.

```text
┌────────────────────────────────────────────────────────────┐
│                 lanqin-email single container              │
│                                                            │
│  ┌─────────┐       ┌────────────┐       ┌──────────────┐   │
│  │  Nginx  │ ───▶  │ Go API     │ ───▶  │ SQLite /data │   │
│  │ Web     │       │ Webmail API│       └──────┬───────┘   │
│  │ static  │       └─────┬──────┘              │           │
│  └─────────┘             │ Maildir sync        │ maps      │
│  ┌─────────┐       ┌─────▼──────┐       ┌──────▼───────┐   │
│  │ Rspamd  │ ◀───▶ │ Postfix    │ ───▶  │ Dovecot/LMTP │   │
│  │ DKIM/AS │       │ SMTP/MTA   │       │ IMAP/POP3    │   │
│  └─────────┘       └────────────┘       └──────────────┘   │
└────────────────────────────────────────────────────────────┘
```

Mail flow:

1. **Receiving**: Postfix strips sender-supplied filing headers → Rspamd scores the message and records the local verdict → Dovecot LMTP uses Sieve to deliver to the appropriate Maildir folder → the API syncs it to the database → Webmail displays it.
2. **Sending**: Webmail calls the API → API builds MIME → SMTP submits to Postfix or an external SMTP server → mail is delivered to the destination.
3. **Local delivery**: In development, internal mailboxes can send directly into the recipient Inbox; if `LANQIN_SMTP_HOST` is not configured, external recipients are not actually delivered.
4. **Third-party clients**: Connect with SMTP 465/587, IMAP 993, or POP3 995; in production, configure certificates that match `LANQIN_PUBLIC_HOSTNAME`.
5. **External mailbox access**: Users can add external IMAP accounts in personal mailbox management. Local-storage mode syncs mail into the database; remote-direct mode reads from the remote server each time and does not write into local mail tables.

## Open API

External integrations should use the versioned `/api/open/v1` endpoints with scoped API Tokens. See the [API guide](docs/API.md) and the machine-readable [OpenAPI 3.1 contract](docs/openapi.json). Sending supports idempotency keys; final delivery events can be ingested through a signed endpoint and all status changes can be pushed through the reliable signed webhook outbox.

## Development and Verification

Start at the repository root. Run the API checks in a subshell so the Web commands still run from the root.

```bash
(cd apps/api && gofmt -l . && go vet ./... && go test ./...)
pnpm install --frozen-lockfile --filter lanqin-email-web...
pnpm --dir apps/web run check
```

`gofmt -l .` should print no filenames. The Web check includes component rules, translations, ESLint, formatting, theme tests, TypeScript and a production build. For a Docker source build, use a separate test environment with its own configuration; see the [deployment guide](./deploy/README.md).

## Production Notes

- In production, change the default admin password. Protect and back up `.env`, the configured database, attachments, Maildir, DKIM private keys, spam policy, and training data.
- The Web UI can sit behind host Nginx / aaPanel / an edge gateway, but SMTP/IMAP/POP3 certificates must be mounted separately for Postfix/Dovecot inside the container.
- Cloud providers often block port 25 by default; if public email does not send or receive, first check ports, security groups, firewalls, and reverse DNS.
- SQLite is suitable for single-node deployments; before multi-node deployment, migrate the database and adjust Postfix/Dovecot query configuration accordingly.
- `/auth-policy`, which Dovecot queries for IMAP/POP3 rate limits, is registered outside `/api` and does not check sessions; it relies on not being proxied by Nginx and only being reachable inside the container. If you expose the API's `8080` publicly, set `LANQIN_AUTH_POLICY_SECRET` and append `?key=<value>` to `LANQIN_AUTH_POLICY_URL`.

## SMTP Submission

- Third-party client SMTP submission on `465/587` is handled by the LanQin API process.
- Before enabling SMTP submission, configure `LANQIN_TLS_CERT_FILE` / `LANQIN_TLS_KEY_FILE`; the API will not expose 465/587 externally with a localhost self-signed certificate.
- Postfix only keeps port `25` for public inbound mail and internal/external relay.
- Webmail/API and third-party client sends are first written into Sent, then enter the send queue.
- The send queue is relayed by a LanQin API background worker to `LANQIN_SMTP_HOST:LANQIN_SMTP_PORT`; failures are audited and retried with backoff.
- v1 supports sending from the user's own mailbox. For send-as, use an enabled alias forwarding source that points to the user's mailbox, or configure `send_as_grants` in the database.
- If the client later writes its own Sent copy through IMAP APPEND, Maildir sync deduplicates by `Message-ID` within the Sent folder.

## License

Copyright (c) 2026 LanQin996.

LanQin Email is licensed under the [GNU General Public License version 3 only](./LICENSE) (`GPL-3.0-only`).

This license applies starting with the commit that introduces this license change. Earlier versions released under the MIT License remain available under their original MIT terms; this change does not revoke permissions already granted for those versions.

Third-party components retain their respective licenses and copyright notices.

## Star History

<a href="https://www.star-history.com/?repos=LanQinTech%2FLanQin-Email&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=LanQinTech/LanQin-Email&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=LanQinTech/LanQin-Email&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=LanQinTech/LanQin-Email&type=date&legend=top-left" />
 </picture>
</a>

Friends: [LINUX DO](https://linux.do/)  —  a new ideal community
