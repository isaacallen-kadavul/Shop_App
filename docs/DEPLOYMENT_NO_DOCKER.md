# FreshCart deployment without Docker

This guide uses a **Render native Node.js web service** and a **managed PostgreSQL database**. It does not require Docker, WSL2, a virtual machine, or an emulator. Docker files remain in the repository for optional future use; they are not part of these instructions.

## Local Windows development

1. Install Node.js 20 or newer and PostgreSQL 17 with the [PostgreSQL Windows installer](https://www.postgresql.org/download/windows/), or create a disposable PostgreSQL database with a managed provider. Keep development data separate from production.
2. From PowerShell, open `backend` and copy `.env.example` to `.env`. Fill only local development values. Keep gateway credentials empty and `PAYMENT_GATEWAY=none` unless deliberately using Razorpay test credentials.
3. If PowerShell blocks `npm.ps1`, run the Windows shim:

   ```powershell
   $env:NODE_USE_SYSTEM_CA = '1'
   npm.cmd ci
   npm.cmd run db:generate
   npm.cmd run db:migrate:dev
   npm.cmd run dev
   ```

   `db:migrate:dev` is for creating development migrations. Apply committed migrations to staging/production with `npm run db:migrate`.
4. The API listens on `http://localhost:3000` by default. Confirm the database-backed check at `http://localhost:3000/api/v1/health`.

Set `DATABASE_URL` in the local process or `.env` to a dedicated development database. Never point development or test commands at production. `NODE_USE_SYSTEM_CA=1` uses Windows' system certificate store for Node TLS validation; do not disable certificate checks.

## Render native Node.js service

Create the service from the repository in Render. Select the **Node** native runtime explicitly (not Docker), set the root directory to `backend`, and create a managed PostgreSQL database in the same region. Put secret values in Render's environment/secret settings; none belong in source files or Flutter build arguments.

Use these service commands:

| Setting | Value |
|---|---|
| Runtime | Node (native) |
| Root directory | `backend` |
| Build command | `npm ci && npm run db:generate && npm run build` |
| Pre-deploy command | `npm run db:migrate` |
| Start command | `npm start` |
| Health check path | `/api/v1/health` |

Render's pre-deploy command is available for paid web services, private services, and background workers. If the chosen plan does not support it, run `npm run db:migrate` once as a release/one-off command against the same production database before routing traffic to the new release. Do not run migrations in every web process's startup command. See [Render deploy commands](https://render.com/docs/deploys), [native runtimes](https://render.com/docs/native-runtimes), and [Prisma deployment](https://render.com/docs/deploy-prisma-orm).

Use the managed database's **internal** connection string for a service in the same Render region. Store it as `DATABASE_URL` in the service secret settings; enable TLS for external access. Render Blueprints support linking a database connection string and `sync: false` secret placeholders, but the settings can also be entered directly in the dashboard. See [Render Postgres](https://render.com/docs/postgresql) and [Render environment secrets](https://render.com/docs/configure-environment-variables).

### Production environment settings

Set explicit business and security values before accepting orders:

| Variable | Production guidance |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Managed PostgreSQL connection string from the host secret store; never commit it. |
| `JWT_ACCESS_SECRET` | Unique random secret of at least 32 characters, stored as a host secret. |
| `CORS_ALLOWED_ORIGINS` | Exact HTTPS origin of the hosted privacy/account pages; do not use `*`. |
| `APP_BASE_URL` | HTTPS origin of the hosted site used in email links. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM` | Authenticated SMTP settings for password reset and deletion mail. Keep password in the host secret store. |
| `DELIVERY_FEE_MINOR`, `FREE_DELIVERY_THRESHOLD_MINOR`, `TAX_RATE_BPS` | Explicit values in INR paise/basis points; confirm the applicable tax treatment with the business tax adviser. Product-specific `taxRateBps` overrides the default. |
| `PAYMENT_COD_ENABLED` | `false` until the COD process is staffed and tested. |
| `PAYMENT_GATEWAY` | `none` until Razorpay test mode, webhooks, refunds, and reconciliation have been validated. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Leave empty until merchant onboarding and test verification. Key secret and webhook secret are server-only. |
| `RAZORPAY_LIVE_ENABLED` | Keep `false`; the API refuses `rzp_live_` keys unless this separate switch is explicitly `true`. |
| `ONLINE_PAYMENT_RESERVATION_MINUTES` | Defaults to 30; expiry queries Razorpay and preserves inventory while any payment attempt is unsettled. |

Render injects `PORT`; the API binds to `0.0.0.0`. Keep the API behind the provider's HTTPS edge. Add `api.<your-domain>` as a custom domain in the service dashboard, then create the DNS record Render specifies and verify it. Render provisions/renews TLS and redirects HTTP to HTTPS; see [custom domains](https://render.com/docs/custom-domains) and [managed TLS](https://render.com/docs/tls). Do not put database, JWT, SMTP, or Razorpay secrets into the Android app.

### Host the privacy and deletion pages

Create a separate Render **static site** from the same repository using `site` as its publish directory. Before deployment, replace the API host placeholders in `site/delete-account.html` and `site/reset-password.html` and replace `SUPPORT_EMAIL` in the public pages with a monitored address. Set the static site's custom domain (for example, `www.<your-domain>`) and use its HTTPS origin in `APP_BASE_URL` and `CORS_ALLOWED_ORIGINS`. Publish and verify the privacy policy and external account deletion request URL before Play submission.

### First deployment and smoke checks

1. Push the reviewed repository to a Git provider connected to Render. The current workspace has no Git metadata, so initialize/publish it before using Git-based deployment.
2. Provision a fresh staging database first. Add its connection string and the staging-only `JWT_ACCESS_SECRET`; leave COD and Razorpay disabled.
3. Deploy with the native Node runtime and pre-deploy migration command. Confirm the migration exits successfully and the deployment's health check returns 2xx.
4. From a workstation, check the public HTTPS endpoint:

   ```powershell
   Invoke-RestMethod 'https://api.<your-domain>/api/v1/health'
   ```

   The response must report `status=ok` and `database=ok`. Verify logs contain no passwords, bearer tokens, reset tokens, or payment secrets.
5. On staging, test registration, email reset/deletion flows, products/search, cart, server-priced quote, COD (if enabled), order cancellation, admin authorization, inventory races, Razorpay test payment/signature/webhooks, and retry/replay behavior. Test from a physical Android phone over HTTPS before using the production hostname.
6. Promote an administrator using `npm run db:promote-admin -- <account-email>` through a protected one-off host shell after that account has registered. Never enable public admin registration.

### Backup and recovery

Use the managed database's automated backups and point-in-time recovery appropriate to the selected plan. Also export encrypted off-host logical backups and periodically restore one to a separate non-production database. Render documents dashboard exports and recovery at [Postgres backups](https://render.com/docs/postgresql-backups).

With PostgreSQL client tools installed, set `DATABASE_URL` and the output path in a protected PowerShell session, then create a custom-format backup:

```powershell
pg_dump --dbname="$env:DATABASE_URL" --format=custom --file="freshcart-$(Get-Date -Format yyyyMMdd-HHmmss).dump"
```

Restore only to a new empty recovery database, never over production:

```powershell
pg_restore --dbname="$env:RECOVERY_DATABASE_URL" --clean --if-exists --no-owner --no-privileges "<backup-file>.dump"
```

After restore, verify row counts, `npx prisma migrate status`, health, and critical order/product queries. Document who can access backups, encryption keys, retention, RPO/RTO, and the recovery procedure. Do not store a plain database password in shell history or backup filenames.

## Android API configuration

Build the app with the public HTTPS API root only:

```powershell
flutter build apk --debug --dart-define=API_BASE_URL=https://api.<your-domain>/api/v1
```

For a Play release, finish Android signing and Play configuration first; use the release command in `docs/PLAY_STORE.md`. Never put the API key secret, webhook secret, SMTP password, or database URL in a `--dart-define`.

### Run on a physical Android phone

On the phone, open **Settings → About phone** and tap **Build number** seven times to enable Developer options. Open **Developer options**, turn on **USB debugging**, connect a data-capable USB cable, and approve the computer's RSA prompt on the unlocked phone. Then run:

```powershell
adb devices -l
flutter devices
flutter run --device-id <device-id> --dart-define=API_BASE_URL=http://<computer-lan-ip>:3000/api/v1
```

Keep the phone and PC on the same private Wi-Fi network, allow inbound TCP 3000 only on that private network in Windows Firewall, and verify `http://<computer-lan-ip>:3000/api/v1/health` from the phone browser. If `adb devices` reports `unauthorized`, unlock the phone and accept the prompt; if it reports no device, try a data cable/USB port and install the phone maker's Windows USB driver if that device needs one. Android Emulator is optional and not used by this workflow. For any release or remote test, use the hosted HTTPS API instead of a cleartext LAN URL.

## Operational limits before production

This guide does not claim a deployment is provisioned or production-ready. No Render service, managed database, domain, SMTP account, Razorpay account, or Play upload key is configured by this repository. Validate the online-payment expiry/late-capture refund flow with Razorpay test credentials, complete staging tests, validate tax with the business, and complete backup restoration before turning on live payments.
