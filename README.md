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
- Tally integration (status is marked by hand)
- GST business details need a provider key (see .env.example); not tested with a real provider
- Follow-up reminders/notifications, password reset by email, custom roles, OpenAPI spec
- Drop-downs and the pipeline board show at most 100 records

## First login in production
1. In Vercel, set `FIRST_ADMIN_USERNAME` and `FIRST_ADMIN_PASSWORD` (10+ characters, a letter and a number), then redeploy.
2. Sign in with them and set up two-factor. The account is created at that moment, only if the database has no users.
3. Delete both settings in Vercel.

## Letterhead for quotations and invoices
Company profile holds what is printed: logo, footer strip of brand logos, tagline, address, GSTIN, MSME number, contact, bank details, default terms (one per line) and closing note. Each customer has a billing and a shipping address.

## Public website

Each company can publish a marketing website from **Website** in the sidebar: home, about, products, solutions, resources (guides), contact, request a quote, and extra pages. Text, products, brands, guides, pictures and contact details are all edited in the admin; "Add sample products and guides" fills empty lists with starter wording to replace with your own.

- The website is the front door of your domain: `/`, `/about`, `/products` and so on. The sign-in stays at `/login`, and people who are already signed in still land on their dashboard at `/`. The same pages are also under `/site`. Until you publish, `/` sends visitors to the sign-in. Set `SITE_AT_ROOT=false` to keep the site only under `/site`, or `SITE_HOSTS=www.example.com` to give the website a separate domain where every page is the website.
- **Website colours** (main, second and dark) can be changed on the Basics tab to match your logo.
- With several companies, set `SITE_TENANT_ID` to the company id whose site should be public; otherwise the first company that has published is used.
- Quote requests and contact messages arrive in **Enquiries** and also create a lead (stage New) and a call follow-up due that day.
- Page text accepts blank lines for paragraphs, `## ` for headings and `- ` for bullets. Raw HTML is never rendered.

- The public website uses smooth scroll reveals, a masked heading reveal, counting numbers, hero parallax, magnetic buttons, a cursor ring on cards (mouse only), a page curtain between pages and a scroll progress line. All of it turns off for visitors who choose "reduce motion" in their device settings.
