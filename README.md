# WinningHub

A responsive match-insights website with weekday fixture grouping, VIP/regular match labels, three VIP access plans, a rotating announcement strip, and a protected admin dashboard.

## Requirements

- Node.js 22.5 or newer (uses the built-in `node:sqlite` module)
- npm

## Run locally

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create your environment file:

   ```bash
   cp .env.example .env
   ```

3. Set a private admin email, a unique password of at least 12 characters, and a random JWT secret of at least 32 characters in `.env`. Never commit `.env`.

   Generate a secret with:

   ```bash
   openssl rand -hex 32
   ```

4. Start the frontend and API:

   ```bash
   npm run dev
   ```

5. Open http://localhost:5173. Use **Admin Login** to sign in with the credentials configured in `.env`.

For a production-style local run:

```bash
npm run build
npm start
``

The server listens on port 4000 by default and serves the built frontend from `dist`.

## Admin dashboard

The first server start creates the configured admin account if it does not already exist. The dashboard supports adding, editing, publishing/unpublishing, marking VIP matches, and deleting fixtures. Match data is stored in the SQLite database at `DATABASE_PATH` (default: `./data/winninghub.sqlite`).

Changing `ADMIN_PASSWORD` after the initial account has been created does not reset the stored password. Password resets should be implemented as a controlled admin operation before production use.

## VIP plans and payments

Displayed plan prices are Daily KSh 280, Weekly KSh 800, and Monthly KSh 2,000. Payment collection and automatic VIP activation are intentionally **not enabled**. The current plan links are enquiry links only. Before accepting payments, integrate a legitimate payment provider (for example, Safaricom Daraja) with server-side callback verification, transaction reconciliation, and secure entitlement records. Do not trust browser-submitted payment status.

## Announcements and responsible use

The bottom ticker contains general product announcements only. It does not invent customer names, ticket purchases, or winning claims. Replace these messages with real, consented and verifiable updates only. Match insights are informational and outcomes are uncertain; no selection guarantees a win. Display the service only to adults and encourage responsible participation.

## Deployment notes

Use a Node.js host that supports Node 22.5+ and persistent disk storage for SQLite. Configure `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` as private environment variables in the hosting dashboard. SQLite data stored on ephemeral serverless filesystems may be lost between deployments; use a managed database for serverless production hosting. Set `NODE_ENV=production` when serving over HTTPS so authentication cookies are marked secure.

## API

- `GET /api/health`
- `GET /api/matches`
- `POST /api/admin/login`
- `POST /api/admin/logout`
- `GET /api/admin/me`
- `GET /api/admin/matches`
- `POST /api/admin/matches`
- `PUT /api/admin/matches/:id`
- `DELETE /api/admin/matches/:id`
