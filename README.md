# WinningHub

WinningHub is a responsive match schedule and VIP insights website with a protected admin dashboard, weekday match grouping, yesterday's results archive, and PalPluss M-Pesa STK checkout.

## Requirements

- Node.js 22.5+
- npm
- PostgreSQL (Neon is configured for the hosted app)

## Local development

\`\`\`bash
git clone https://github.com/disonmeimat-sudo/winnighub.git
cd winnighub
cp .env.example .env
npm install
\`\`\`

Set \`DATABASE_URL\`, \`JWT_SECRET\` (32+ random characters), \`ADMIN_EMAIL\`, and \`ADMIN_PASSWORD\` (12+ characters) in \`.env\`. Never commit \`.env\`.

Generate a JWT secret with \`openssl rand -hex 32\`.

Start the app:

\`\`\`bash
npm run dev
\`\`\`

Open http://localhost:5173 and use **Admin Login**.

## Admin dashboard

The admin dashboard supports:

- Adding, editing, publishing/unpublishing and deleting matches.
- Choosing the weekday where each match is displayed (Monday–Sunday), independently of kickoff date.
- Entering team names, competition, kickoff date/time, selection, odds and VIP/regular status.
- Adding and deleting historical result records. Records dated yesterday appear in the public **Yesterday's winnings** section.

The initial admin account is created from \`ADMIN_EMAIL\` and \`ADMIN_PASSWORD\` on first database initialization. Changing those environment variables later does not reset an existing password.

## VIP plans and PalPluss STK Push

VIP plan prices: Daily KSh 280, Weekly KSh 800, Monthly KSh 2,000.

The checkout uses the official PalPluss Node SDK. Configure these server-side environment variables when your PalPluss merchant account is ready:

- \`PALPLUSS_API_KEY\` — required
- \`PALPLUSS_CHANNEL_ID\` — optional if your PalPluss account has a default channel
- \`PALPLUSS_CALLBACK_URL\` — public URL ending in \`/api/webhooks/palpluss\`
- \`PALPLUSS_BASE_URL\` — optional; defaults to PalPluss production API

The webhook validates the event structure and checks the transaction against PalPluss before updating the local payment record. Public payment status is available at \`GET /api/payments/status/:reference\`; admin payment records are available at \`GET /api/admin/payments\`.

Do not mark a payment successful based on a browser response or customer screenshot. Payment status is updated only after provider-side verification. Test with PalPluss credentials and a configured channel before accepting real payments. A successful payment is recorded; automated user accounts or VIP entitlement provisioning are not currently part of this app.

## Responsible use

Sports outcomes are uncertain. No selection guarantees a win or return. The public results area must contain only accurate results entered by the administrator; do not publish invented customer wins or testimonials. The service is intended for adults (18+) and should be used responsibly.

## Deployment

The GitHub \`main\` branch is linked to Vercel. Configure production environment variables in Vercel project settings. The app uses Neon PostgreSQL, not SQLite, so records persist independently of Vercel's function filesystem.

## API

- \`GET /api/health\`
- \`GET /api/matches\`
- \`GET /api/yesterday-winnings\`
- \`POST /api/admin/login\`
- \`POST /api/admin/logout\`
- \`GET /api/admin/me\`
- \`GET /api/admin/matches\`
- \`POST /api/admin/matches\`
- \`PUT /api/admin/matches/:id\`
- \`DELETE /api/admin/matches/:id\`
- \`GET /api/admin/winnings\`
- \`POST /api/admin/winnings\`
- \`DELETE /api/admin/winnings/:id\`
- \`GET /api/admin/payments\`
- \`POST /api/payments/palpluss/stk-push\`
- \`GET /api/payments/status/:reference\`
- \`POST /api/webhooks/palpluss\`
