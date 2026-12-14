# Production deployment

For the supported Windows/local development and managed-hosting path, see [Docker-free deployment](DEPLOYMENT_NO_DOCKER.md). Docker and Compose below are optional and are not required to develop, test, migrate, or deploy FreshCart.

## Docker host with HTTPS

This section is retained only for teams that choose to use Docker on a separate capable host.

The production Compose file runs PostgreSQL on a private container network, the API without a public port, and Caddy as the only public entry point. Caddy obtains and renews HTTPS certificates for the site and API domains.

1. Provision a Linux host with Docker Engine and Compose v2. Point `SITE_DOMAIN` and `API_DOMAIN` DNS A/AAAA records at it. Allow inbound TCP 80/443 and UDP 443.
2. Copy `deploy/.env.production.example` to `deploy/.env.production`; create random values rather than reusing a password. For example, on a trusted host use `openssl rand -hex 32` for `POSTGRES_PASSWORD` and `openssl rand -hex 48` for `JWT_ACCESS_SECRET`.
3. Edit `site/delete-account.html` and `site/reset-password.html`: replace `https://YOUR_API_HOST/api/v1` with `https://<API_DOMAIN>/api/v1`, and replace `SUPPORT_EMAIL` in both public policy pages with an actively monitored address.
4. Set `APP_BASE_URL` behavior through `SITE_DOMAIN` (the compose file sets it), configure SMTP so password reset and external account deletion confirmation work, and review delivery/tax settings.
5. Start from the repository root: `docker compose --env-file deploy/.env.production -f backend/docker-compose.production.yml up -d --build`. Compose runs the one-shot `migrate` service before starting the API.
6. Verify `https://<API_DOMAIN>/api/v1/health`, the privacy page, deletion page and reset page. Check logs with `docker compose --env-file deploy/.env.production -f backend/docker-compose.production.yml logs migrate api`. Create a normal account, then promote the first administrator with `docker compose --env-file deploy/.env.production -f backend/docker-compose.production.yml exec api npm run db:promote-admin -- admin@example.com`.
7. Configure encrypted off-host database backups and test a restore before taking live orders. On the Docker host, run `mkdir -p backups`, then `docker compose --env-file deploy/.env.production -f backend/docker-compose.production.yml exec -T db pg_dump -U freshcart -d freshcart -Fc > backups/freshcart-$(date -u +%F-%H%M%S).dump`. Copy backups to encrypted off-host storage. To test a dump safely, create a separate database with `docker compose --env-file deploy/.env.production -f backend/docker-compose.production.yml exec -T db createdb -U freshcart freshcart_restore_test`, then restore with `docker compose --env-file deploy/.env.production -f backend/docker-compose.production.yml exec -T db pg_restore -U freshcart -d freshcart_restore_test --no-owner < backups/<backup-file>.dump`. The included compose volume is persistent storage, not a backup or high-availability setup. For managed PostgreSQL, store its TLS-required connection string in the secret store and adapt/remove the local `db` service.

Do not expose PostgreSQL or port 3000 publicly. Keep `CORS_ALLOWED_ORIGINS` limited to the account-deletion/reset website origin. Native Android API calls do not need browser CORS access.

## Environment variables

See `backend/.env.example` and `deploy/.env.production.example`. The production Compose migration job runs `prisma migrate deploy` before the API starts. Back up the database before production migrations. Use database TLS (`sslmode=require` or the managed provider's equivalent) when the database is outside the private container network.

The API emits structured request logs through Pino and exposes `/api/v1/health`, which also checks PostgreSQL. Connect these to the hosting provider's log retention and uptime alerting; no external monitoring service is configured in this repository.

## Flutter release configuration

Set the public API URL at build time. It is not a secret:

```powershell
flutter pub get
flutter analyze
flutter test
flutter build appbundle --release --dart-define=API_BASE_URL=https://<API_DOMAIN>/api/v1 --obfuscate --split-debug-info=build/symbols --build-name=1.0.0 --build-number=1
```

The API base URL must be HTTPS. Never put JWT secrets, SMTP passwords, Razorpay secret, webhook secret, or database credentials in `--dart-define` or the Flutter bundle.
