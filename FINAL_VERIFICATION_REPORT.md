# FreshCart final verification report

**Checked:** 21 October 2026  
**Release status: NOT READY for production or Google Play submission.** The backend and disposable PostgreSQL checks pass. Flutter SDK archive recovery and Flutter/Android build verification are still in progress. No production service, credentials, signing key, or physical phone is configured.

## 1. Work completed

- Preserved the existing Flutter, Express, Prisma, PostgreSQL, checkout, order, inventory, authentication, and admin features.
- Added expiring Razorpay payment reservations, guarded stock restoration, late-capture refund queuing, idempotent refund reconciliation, webhook deduplication coverage, and a cleanup fix for failed payment setup.
- Added the Docker-free Windows and Render deployment guide and physical Android phone setup guide. Docker files are retained as an optional path; Docker, WSL2, a virtual machine, and Android Emulator were not used.
- Kept database, SMTP, Razorpay, and Android signing credentials blank in checked-in templates. Live payments remain gated off by default.
- The workspace has no `.git` directory, so there is no Git diff or commit history available to compare against the earlier baseline.

## 2. Toolchain and Android SDK

| Tool | Current verification |
|---|---|
| Node.js / npm | Node `v24.22.0`, npm `11.19.1`; backend commands use `npm.cmd` and `NODE_USE_SYSTEM_CA=1`. |
| PostgreSQL | PostgreSQL `17.11` in a temporary, loopback-only cluster on port `55432`; tests use only the disposable `freshcart_backend_verify` database. |
| Docker / WSL2 / VM / Emulator | Intentionally not installed or used. |
| Android Studio / Java | Android Studio installed. `JAVA_HOME` is configured for its JBR `25.0.3` to match the project Gradle wrapper. |
| Android SDK | Platform `36`, Build Tools `36.0.0`, Platform Tools `37.0.1`, and Command-line Tools `22.0` are installed. SDK licenses were accepted. `ANDROID_HOME` and `ANDROID_SDK_ROOT` now point to `%LOCALAPPDATA%\Android\Sdk`; `adb devices -l` currently reports no attached phone. |
| Flutter / Dart | **Pending.** The first archive failed official size/hash validation and was preserved. A separate official `3.47.5` archive is being resumed and will be checksum-verified before extraction. Flutter/Dart PATH setup and `flutter doctor -v` have not yet run. |

## 3. Backend checks

The shared `backend/node_modules` directory has unreadable Windows filesystem entries. To preserve it, dependencies and checks run from `D:\FreshCartBackendVerify`. A SHA-256 comparison confirmed that 36 backend source/config files in that disposable copy match the workspace, including the later payment cleanup fix and test.

| Check | Result |
|---|---|
| `npm ci` | Passed earlier in the disposable backend copy. |
| `npm run db:generate` | Passed; Prisma Client `6.19.3`. |
| `npm run db:migrate` | Passed against the disposable PostgreSQL database; 3 migrations are present and there are no pending migrations. |
| TypeScript typecheck | Passed. |
| ESLint | Passed. |
| Backend build | Passed. |
| Unit tests | Passed: 4 files, 13 tests. The three database integration tests are skipped unless explicitly enabled. |
| PostgreSQL integration tests | Passed: 3 tests cover expired reservation stock restoration, unsettled payment reservation, late-capture refund reconciliation and idempotency, webhook replay, and failed payment setup cleanup. |
| Runtime health | Previously passed against the disposable database: `/api/v1/health` returned `status=ok` and `database=ok`. |
| Production dependency audit | Passed: `npm audit --omit=dev --omit=optional` reports 0 vulnerabilities. |
| Full dependency audit | **Not clean:** 3 high findings remain in Prisma 6.19.3's development CLI/config dependency chain through `deepmerge-ts` <8 (GHSA-ggr8-5vv4-36mx). npm proposes Prisma 7.10.1, a major upgrade; Prisma 7 migration work has not been undertaken. The findings are not in the production runtime dependency audit. |

The integration run uses mocked Razorpay HTTP responses and local test credentials only; it did not make real payments. Prior disposable HTTP exercises covered server-priced totals, customer isolation, COD stock restoration, last-item concurrent purchases, admin authorization, and webhook HMAC validation.

## 4. Commerce and payment behavior reviewed

- The backend calculates item prices, discounts, tax, delivery charges, and order totals; client-provided totals are not authoritative. Tax math is covered, but the business's India tax treatment and actual rates still require confirmation. The template fallback is `TAX_RATE_BPS=0`; default delivery is 4000 paise with free delivery from 49900 paise.
- Checkout reserves stock transactionally and uses conditional stock updates. The integration suite verifies release occurs once and that a pending/authorized provider attempt retains stock rather than risking an already-authorized purchase.
- Stale online reservations are released only after Razorpay reports no payment attempts or only matching failed, uncaptured attempts. Gateway errors, unsettled attempts, or mismatched amounts/currencies retain the reservation for a safe retry/review.
- A verified late capture on an expired, cancelled order queues a full refund. Retries use a stable Razorpay refund idempotency key; refund state is reconciled from Razorpay, and failed/manual-conflict refunds require operator review.
- Webhooks validate the HMAC over the raw body and deduplicate provider event IDs. A client callback alone cannot mark a payment paid; server verification checks the provider signature and captured payment details.
- `RAZORPAY_LIVE_ENABLED=false`, `PAYMENT_GATEWAY=none`, and `PAYMENT_COD_ENABLED=false` are the template defaults. No real payment was attempted.

## 5. Flutter verification

| Check | Result |
|---|---|
| Official Flutter stable SDK | Archive recovery is in progress; no extraction until the SHA-256 matches Flutter's release metadata (`0ccd71931f49c2fbe394b1eeb6d79af3d624058a043ea0d03d34160581624fb8`). |
| `flutter doctor -v` / Android licenses | Pending SDK verification. Android SDK licenses were accepted with `sdkmanager`. |
| `flutter pub get` | Pending; `pubspec.lock` currently has no `razorpay_flutter` entry, so its resolved version is not yet verified. |
| `flutter analyze` / `flutter test` | Pending. |
| `flutter build apk --debug` | Pending. This can run without a device or emulator once Flutter is installed. |
| Physical-device run / phone API test | Not run because `adb devices -l` finds no phone. Follow [ANDROID_WINDOWS_SETUP.md](docs/ANDROID_WINDOWS_SETUP.md) after connecting one. |

## 6. Android release and Google Play

- Android `applicationId` and namespace are `com.freshcart.app`; `compileSdk` and `targetSdk` are `36`. The installed API 36 SDK components match this target. Google Play requires API 36 or higher for new mobile apps and updates submitted from 31 August 2026. [Target API policy](https://support.google.com/googleplay/android-developer/answer/11926878)
- The main manifest requests Internet access; debug builds separately allow cleartext HTTP for local-device development. The final merged manifest still needs inspection after a successful build.
- Release Gradle configuration refuses release tasks until `android/key.properties` contains signing settings. No upload keystore or signing passwords exist. No release AAB was generated.
- The checked-in Android launcher artwork is still the Flutter starter mark; replace it with FreshCart branding and provide the required Play listing icon before submission. No Play screenshot set or feature graphic is present.
- The app has in-app account deletion and an external deletion page template, but the privacy/deletion pages still need a public HTTPS host, real support contact, and end-to-end verification. Play requires both deletion routes for apps that allow account creation. [Account deletion policy](https://support.google.com/googleplay/android-developer/answer/13327111)
- Complete the Play Console Data safety form from FreshCart's actual data and SDK behavior, and publish the matching privacy policy. [Data safety requirements](https://support.google.com/googleplay/android-developer/answer/10787469)
- The current listing policy requires at least two screenshots across different device types, an app icon, and a feature graphic; screenshots must show the actual app. [Store listing assets](https://support.google.com/googleplay/android-developer/answer/9866151)
- Grocery checkout is for physical goods, for which Google Play Billing must not be used. [Payments policy](https://support.google.com/googleplay/android-developer/answer/9858738)
- Play signing, app access instructions, content rating, target audience, ads declaration, store text, developer verification, and internal/closed testing remain publisher tasks. No Play Console account was accessed.

## 7. Docker-free deployment

[DEPLOYMENT_NO_DOCKER.md](docs/DEPLOYMENT_NO_DOCKER.md) documents native Windows Node/PostgreSQL development and Render native Node hosting with managed PostgreSQL, pre-deploy Prisma migrations, HTTPS/domain setup, secrets, SMTP, health checks, backup, and restore. Deployment has not been provisioned or tested with Render; production PostgreSQL, domain, SMTP, monitoring, and backups do not yet exist.

Use `npm run db:migrate` as a release/pre-deploy operation against the intended staging or production database. Never point development/test commands at production. Docker/Compose instructions in [DEPLOYMENT.md](docs/DEPLOYMENT.md) are explicitly optional and were not run.

## 8. Credentials and settings still needed

All templates remain blank/defaulted. Supply values only through protected local configuration or the hosting provider's secret store:

- Managed PostgreSQL `DATABASE_URL` (TLS-enabled) for hosting; local development database credentials belong only in `backend/.env`.
- A unique `JWT_ACCESS_SECRET` of at least 32 characters.
- SMTP host, port, secure mode, username, password, and `EMAIL_FROM` for reset/deletion email.
- Public HTTPS site/API domains, `APP_BASE_URL`, exact `CORS_ALLOWED_ORIGINS`, and a monitored `SUPPORT_EMAIL`.
- Business-approved tax rates, delivery fee/free-delivery threshold, and the operational COD decision.
- Razorpay test `KEY_ID`, `KEY_SECRET`, and `WEBHOOK_SECRET` for staging. Keep the live switch off until merchant onboarding and full staging verification.
- A protected Play upload keystore, alias, store password, and key password. Do not place these in Git or Flutter build arguments.
- The public HTTPS `API_BASE_URL` is a build value, not a secret.

See [CREDENTIALS.md](docs/CREDENTIALS.md) for the settings map. Do not provide keys in chat or commit populated `.env` files.

## 9. Remaining blockers and exact next steps

1. Finish the separate Flutter archive download, verify exact official length and SHA-256, then extract to `D:\flutter`. Persist `D:\flutter\bin` in the user PATH; `ANDROID_HOME`, `ANDROID_SDK_ROOT`, Android Platform Tools, Command-line Tools, and Android Studio JBR are configured.
2. In a new PowerShell window run `flutter --version`, `dart --version`, `flutter doctor --android-licenses`, and `flutter doctor -v`.
3. From the repository root run `flutter pub get`, `flutter analyze`, `flutter test`, then `flutter build apk --debug --dart-define=API_BASE_URL=http://127.0.0.1:3130/api/v1`. Fix any surfaced Flutter errors and confirm `pubspec.lock` includes Razorpay.
4. Connect the Android phone, enable Developer options → USB debugging, approve its RSA prompt, and check `adb devices -l` and `flutter devices`. Then run `flutter run --device-id <device-id> --dart-define=API_BASE_URL=http://<computer-lan-ip>:3000/api/v1` while the development API is reachable on the private LAN. No emulator is needed.
5. Before staging, finish the Prisma 7 advisory review; stage with test Razorpay credentials and validate payment/refund webhooks. Confirm tax settings with the business adviser and verify backup restore.
6. Publish privacy/deletion pages, replace the Flutter starter icon, capture listing screenshots and feature graphic, finish Play Console declarations, and create/back up the Play upload keystore. Only then build a signed AAB using the production HTTPS API URL.
7. Provision the Render native Node service and managed PostgreSQL database, run migrations and staging checks, configure HTTPS/domain/SMTP/secrets/monitoring/backups, and test recovery before accepting real orders.

**Do not treat the current checks as production-readiness approval.** Flutter checks/build, physical-phone connectivity, provider end-to-end test payments, Render deployment, signed AAB generation, and Play Console review are still outstanding.
