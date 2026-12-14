# FreshCart

FreshCart is a Flutter grocery shopping client with an Express/TypeScript API, Prisma/PostgreSQL storage, server-priced checkout, delivery addresses, inventory reservation, order history/tracking, staff order controls, and a configurable Razorpay checkout adapter.

## Run locally

1. Install Node.js and native PostgreSQL on Windows, or use a disposable managed development database. Copy `backend/.env.example` to `backend/.env` and set only development values.
2. In PowerShell, run the backend directly with Node (no Docker, WSL2, VM, or emulator required):

   ```powershell
   cd backend
   $env:NODE_USE_SYSTEM_CA = '1'
   npm.cmd ci
   npm.cmd run db:generate
   npm.cmd run db:migrate:dev
   npm.cmd run db:seed
   npm.cmd run dev
   ```

3. Install the official Flutter SDK and Android SDK, then run `flutter pub get`. Connect a physical Android phone with USB debugging enabled and use `flutter run --dart-define=API_BASE_URL=http://<computer-lan-ip>:3000/api/v1`. Keep the phone and computer on the same trusted network; allow port 3000 through Windows Firewall only for that private network. Android Emulator is optional.
4. Create an account. Cash on delivery and online payments are disabled until deliberately configured in the backend environment.

See the [Windows Android and physical-phone setup](docs/ANDROID_WINDOWS_SETUP.md), [Docker-free deployment guide](docs/DEPLOYMENT_NO_DOCKER.md), [API reference](docs/API.md), [payment setup](docs/PAYMENTS.md), the [credential checklist](docs/CREDENTIALS.md), and the [Play Store checklist](docs/PLAY_STORE.md). Docker deployment instructions are retained as an optional path in [deployment instructions](docs/DEPLOYMENT.md).
