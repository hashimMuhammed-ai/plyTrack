# Plywood Expense & Sales Tracker (`plyTrack`)

A mobile app and backend API for a plywood company owner to record expenses, sales, and payments in plain English, with AI-assisted parsing, party ledger tracking, and P&L / PDF reporting.

## Monorepo Structure

- `apps/api` — NestJS + Prisma + PostgreSQL backend API
- `apps/mobile` — Expo React Native (TypeScript) mobile app
- `libs/shared-types` — Shared TypeScript types, enums, and Zod schemas

## Local Development

1. **Install dependencies:**
   ```sh
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` in the workspace root and fill in the values:
   ```sh
   cp .env.example .env
   ```
   Required variables:
   - `DATABASE_URL` — PostgreSQL connection string (default local Docker: `postgresql://plywood:plywood@localhost:5433/plywood_tracker?schema=public`)
   - `JWT_SECRET` — Long random secret for signing JWTs
   - `GEMINI_API_KEY` — Google Gemini API key for natural-language entry parsing
   - `OWNER_EMAIL` — Seeded owner login email
   - `OWNER_PASSWORD` — Seeded owner login password

3. **Start PostgreSQL and initialize the database:**
   ```sh
   docker compose up -d
   npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma
   ```
   To run migrations and seed the owner account and default categories from `apps/api`:
   ```sh
   cd apps/api
   npx prisma migrate dev --config=prisma7.config.ts
   npx prisma db seed --config=prisma7.config.ts
   ```

4. **Run the API and Mobile app:**
   ```sh
   npx nx serve api
   npx nx start mobile
   ```
   The API listens on `http://localhost:3000/api` by default.

---

## Deploying the API

The backend is a standard Node.js (NestJS) application backed by PostgreSQL.

### 1. Provision PostgreSQL & Environment Variables

Provision a managed PostgreSQL instance (e.g., Railway, Render, Supabase, RDS, or a VPS) and configure the following environment variables on your host:

- `DATABASE_URL` — Production PostgreSQL connection string
- `JWT_SECRET` — Strong random secret (do not reuse the example value)
- `GEMINI_API_KEY` — Gemini API key
- `OWNER_EMAIL` — Owner login email (used during initial seed)
- `OWNER_PASSWORD` — Strong owner password (used during initial seed)
- `PORT` — Optional; defaults to `3000` (most PaaS providers inject this automatically)

### 2. Build the Production Bundle

From the repository root:

```sh
npx nx build api --configuration=production
npx nx prune api
```

This outputs the compiled bundle and pruned `package.json` / lockfile to `dist/apps/api`.

### 3. Run Database Migrations and Initial Seed

Run Prisma migrations against the production database before starting the server:

```sh
cd apps/api
npx prisma generate --config=prisma7.config.ts
npx prisma migrate deploy --config=prisma7.config.ts
```

For a fresh database, seed the owner user and the 11 default expense categories:

```sh
npx prisma db seed --config=prisma7.config.ts
```

### 4. Start the Server

From the workspace root (or inside `dist/apps/api` with production dependencies installed):

```sh
node dist/apps/api/main.js
```

All routes are served under the `/api` global prefix (e.g. `https://your-api-domain.com/api/auth/login`). Place the service behind HTTPS (handled automatically by platforms like Vercel, Railway, Render, Fly.io, or a reverse proxy such as Nginx/Caddy) so mobile traffic and JWTs are encrypted in transit.

### Deploying to Vercel + Neon

The repository includes [vercel.json](vercel.json) and [api/index.js](api/index.js) so `apps/api` can run as a Vercel serverless function backed by Neon PostgreSQL:

1. **Create a Neon database** and copy both connection strings:
   - **Pooled** (`-pooler` hostname) — use as `DATABASE_URL` in Vercel environment variables.
   - **Direct** (unpooled) — use locally when running Prisma migrations.
2. **Run migrations & seed against Neon** (from `apps/api`, setting `DATABASE_URL` to your Neon **direct** URL):
   ```sh
   cd apps/api
   npx prisma migrate deploy --config=prisma7.config.ts
   npx prisma db seed --config=prisma7.config.ts
   ```
3. **Import the repo in Vercel** (leave Root Directory as repo root `.`):
   - Set environment variables: `DATABASE_URL` (Neon **pooled** URL), `JWT_SECRET`, `GEMINI_API_KEY`, `OWNER_EMAIL`, `OWNER_PASSWORD`.
   - Vercel uses `vercel.json` to run `prisma generate`, build `dist/apps/api`, and route `/api/(.*)` to `api/index.js`.

---

## Building the Android APK

The mobile app is configured with Expo and EAS Build (`apps/mobile/eas.json`). The `preview` profile is already configured to output a standalone `.apk` (`"buildType": "apk"`).

### 1. Prerequisites

- An [Expo](https://expo.dev) account
- EAS CLI installed globally:
  ```sh
  npm install -g eas-cli
  eas login
  ```
- In `apps/mobile/app.json`, ensure `expo.android.package` is set to a unique reverse-domain identifier (e.g. `"com.yourcompany.plytrack"`).

### 2. Point the App to Your Deployed API

The mobile app reads `EXPO_PUBLIC_API_URL` in `apps/mobile/src/config/env.ts` (if unset, Android defaults to `http://10.0.2.2:3000/api`, which only works on the Android emulator).

Set `EXPO_PUBLIC_API_URL` to your deployed API's base URL (including `/api`), either in your EAS environment / `apps/mobile/eas.json` `preview.env`, or via EAS Secrets:

```sh
eas env:create --name EXPO_PUBLIC_API_URL --value https://your-api-domain.com/api --environment preview
```

### 3. Build the APK with EAS

Run the build from `apps/mobile`:

```sh
cd apps/mobile
eas build -p android --profile preview
```

If this is your first Android build for the project, EAS will prompt to generate an Android Keystore and link the project. Once the build finishes, EAS prints a download URL and QR code for the `.apk`.

> **Local build alternative:** If you have the Android SDK and JDK installed locally, you can also run `eas build -p android --profile preview --local` from `apps/mobile` to produce the `.apk` on your machine without waiting in the cloud queue.

### 4. Install on an Android Device

1. Download the `.apk` from the EAS build link onto the Android phone.
2. Open the downloaded file and allow installation from unknown sources if prompted.
3. Launch the app and sign in with `OWNER_EMAIL` and `OWNER_PASSWORD`.
