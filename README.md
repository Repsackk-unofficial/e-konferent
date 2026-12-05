# E-Konferent — English edition (MVP)
Self-hosted room and equipment booking application. Node.js 22, Express, PostgreSQL/Supabase, HTML/CSS/JS. English interface and English sample data. Existing database records are not translated automatically. No payments, email delivery or technical license activation included.

## Installation
1. Install Node.js 22 and create a fresh Supabase project. Use a separate database per buyer. Never use the seller's database. Copy `backend/.env.example` to `backend/.env` and replace every placeholder. Use Connect > Session pooler for IPv4; percent-encode special characters in the password. Keep SSL verification enabled and configure the trusted CA if needed. `DB_SSL_VERIFY=false` is an insecure local troubleshooting option only.
2. Generate a secret with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Set a unique admin password (12+ characters). Keep .env private.
3. From project root run `npm install`, `npm run db:init`, then `npm start`.
4. Open http://localhost:3000 and log in using your configured administrator credentials. Optional: `npm --prefix backend run db:demo` adds 3 fictional facilities and 12 rooms (no demo accounts). Create managers and employees in the admin panel.

## Render
Create Web Service using repository root (Root Directory empty). Build: `npm install`. Start: `npm run db:init && npm start`. Set DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, NODE_ENV=production, TRUST_PROXY=1 (verify proxy topology). Render provides PORT. Use a separate private repository. Do not expose demo accounts on a production database. After initialization, admin password changes require an explicit account update; init does not reset existing users.

## Automatic release
The server checks expiration every 30 seconds and on relevant requests. To keep releases running when the web service sleeps, enable pg_cron in Supabase and run `SELECT cron.schedule('ekonferent-expire', '* * * * *', 'SELECT public.expire_reservations()');` once. Release is checked on a schedule, not exactly at the second.

## Before production
Verify login and registration, all roles and cross-facility access (public rooms are intentionally visible), overlapping reservations, check-in expiration, equipment status, service order transactions, gallery and dark mode. Configure database access, backups, TLS and rate limiting for the real deployment. The included limiter is per-process, not distributed. No completed security audit or live database/browser test is claimed. Demo visuals and room parameters are illustrative. See LICENSE.txt for proposed commercial terms; third-party dependencies remain subject to their own licenses.
