# Production configuration checklist

Values are intentionally blank in the checked-in templates. Enter secrets only on the production host or the protected workstation file named below; never add them to Flutter source, Git or the AAB.

| Value | Purpose | Where it belongs |
|---|---|---|
| `POSTGRES_PASSWORD` | Password for the bundled production PostgreSQL service. Use a URL-safe random value (for example 32 random bytes encoded as hex). | `deploy/.env.production` on the host. |
| `DATABASE_URL` | Prisma's PostgreSQL connection. The bundled Compose deployment builds it from the private DB service and `POSTGRES_PASSWORD`; managed PostgreSQL deployments must set the provider's TLS-enabled connection string in the host secret store. | `backend/.env` locally or the API hosting secret store; production Compose derives it from `POSTGRES_PASSWORD`. |
| `JWT_ACCESS_SECRET` | Signs short-lived access tokens. Use at least 32 random characters; do not reuse it for SMTP or payment secrets. | Backend environment / hosting secret store. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Authenticates protected server-side product and category image uploads. The API secret is never sent to Flutter. | `backend/.env` for local development or the API hosting secret store. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM` | Sends password reset and external account deletion confirmation email. `SMTP_PASSWORD` is secret; the others are provider settings. | Backend environment / hosting secret store. |
| `SITE_DOMAIN`, `API_DOMAIN`, `ACME_EMAIL` | Public HTTPS website/API hostnames and the email used by Caddy's certificate issuer. Point both domains to the host first. | `deploy/.env.production`; website/API domain values are also used to replace `YOUR_API_HOST` in the two HTML forms. |
| `APP_BASE_URL`, `CORS_ALLOWED_ORIGINS` | Builds email links to the hosted website and permits the deletion/reset website to call the API. | Production Compose derives both from `SITE_DOMAIN`; local backend `.env` needs the site URL and allowed site origin. |
| `RAZORPAY_KEY_ID` | Identifies the configured Razorpay merchant account; the API returns this public checkout key to the Flutter SDK. | Backend hosting secret/config store only. Leave blank until merchant onboarding. |
| `RAZORPAY_KEY_SECRET` | Authenticates server-side Razorpay order/payment API calls and checkout signature verification. | Backend hosting secret store only. Never Flutter, Git, website HTML or client build arguments. |
| `RAZORPAY_WEBHOOK_SECRET` | Verifies raw-body Razorpay webhook signatures. Configure the same value in Razorpay's webhook dashboard and API hosting secrets. | Backend hosting secret store and Razorpay dashboard. |
| `RAZORPAY_LIVE_ENABLED` | Explicit second switch required alongside a key beginning `rzp_live_`; defaults to `false` so adding live credentials alone cannot enable real charges. | Backend hosting settings; set `true` only after production configuration and payment operations are approved. |
| `API_BASE_URL` | Public API root compiled into the Flutter app, such as `https://api.example.com/api/v1`. This is public, not a secret. | Flutter release command via `--dart-define`; never include backend credentials in Flutter build arguments. |
| Upload keystore password, key password, alias and keystore file | Signs the Android release bundle. | Protected local `android/key.properties` and `android/upload-keystore.jks`; both are excluded from Git. Upload key is registered with Play App Signing. |
| `SUPPORT_EMAIL` | Monitored privacy/help address displayed on public pages. | Replace in `site/privacy.html` and `site/delete-account.html` before deployment. |

Related non-secret business settings: `PAYMENT_GATEWAY=none` until Razorpay is ready; `PAYMENT_COD_ENABLED=false` until COD is operational; `DELIVERY_FEE_MINOR`, `FREE_DELIVERY_THRESHOLD_MINOR`, and `TAX_RATE_BPS` configure checkout. Set product-specific `taxRateBps` through the admin product API. Have the business tax adviser confirm the rates before live sales. Keep secrets in the host's secret manager if the selected hosting provider offers one.

Generate server secrets on a trusted machine (examples for Linux/macOS): `openssl rand -hex 32` for the database password and `openssl rand -hex 48` for the JWT secret. The Google Play account, FreshCart merchant account and SMTP provider credentials are provisioned by their respective account owners; no FreshCart API key is hardcoded or required in Flutter.
