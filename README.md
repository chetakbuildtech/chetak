# Chetak

Multi-company CRM, sales documents, purchasing and stock. Next.js (web and API), MongoDB, Vercel Blob.

## Run on your computer
Needs Node 20.9 or newer.

    cd apps/web
    npm install
    cp .env.example .env.local      # then fill it in
    npm run create-user             # company super admin; asks for username, email and password
    DEVELOPER_EMAIL=you@example.com DEVELOPER_PASSWORD='a long password' \
      node --env-file=.env.local scripts/create-developer.mjs
    npm run build && npm start      # or: npm run dev

For plain http://localhost with `npm start`, also set `COOKIE_SECURE=false` in `.env.local`. Never set it on Vercel.

First sign-in: set up two-factor, add a company and its super admin, then sign in as that admin.
Collections and indexes are created automatically on a new database.

## Deploy on Vercel
1. Import the repository and set **Root Directory** to `apps/web`.
2. Add `MONGODB_URI`, `MONGODB_DB`, `JWT_SECRET`, `ENCRYPTION_KEY` for Production (and Preview if used).
3. Connect a **private** Blob store. A public store will not work.
4. In Atlas, allow connections from Vercel.
5. Run the create-developer command above against the production database once.

## Tests
    TEST_MONGODB_URI='mongodb://127.0.0.1:27017/?replicaSet=rs0' npm test
Needs a local MongoDB replica set. 33 scenario tests; they refuse to run against a remote database.

## Not built yet
- Android app
- HSN/SAC codes on items and invoices (normally required on GST invoices)
- Tally integration (status is marked by hand)
- Automatic stock deduction when an invoice is issued
- Follow-up reminders/notifications, password reset by email, custom roles, OpenAPI spec
- Drop-downs and the pipeline board show at most 100 records
