# Wholesale Raw Herbs (Node.js)

Website and admin panel for a wholesale supplier of herbal raw materials and pooja items.
Express + EJS, data in a JSON file. Customers send enquiries (WhatsApp or form); there is no
online payment. Products can show a price or "Price on request".

## Run locally
1. Install Node.js 18 or newer.
2. `npm install`
3. `npm start`
4. Website: http://localhost:3000 · Admin: http://localhost:3000/admin

On the first run the terminal prints the admin password. To choose it yourself, set
`ADMIN_PASSWORD` before the first run. Forgotten password: stop the server, then
`npm run reset-password -- "NewPassword"`.

## Features
- **Catalogue:** products with photos, categories, price or "Price on request", quantity picker
  (per kg, per piece, …) and "Enquiry on WhatsApp". Descriptions pasted as a table
  (tab-separated, e.g. from Excel) are shown as a neat table.
- **Enquiries:** popup form (opens once per visit) and Contact page form, saved in
  Admin → Enquiries and emailed to the addresses in Admin → Settings (via FormSubmit, or your
  own Gmail with an App Password).
- **Admin panel:** dashboard and analytics (visits, product views, WhatsApp enquiries),
  products, Excel/CSV bulk upload and export, categories, home banners, blog, enquiries, settings.
- **Blog:** posts with cover photo and simple formatting; home page slider and blog page.
- **Design:** responsive, home banner made from product photos, version-stamped CSS/JS so
  browsers always get the latest files after a deploy.

## Folders
- `server.js`, `routes/`, `lib/` : application (`lib/store.js` is the JSON data store)
- `views/` : pages (`views/admin/` is the admin panel)
- `public/` : CSS, JS, images (`public/img/products/` product photos), uploads
- `data/db.json` : products, settings, enquiries, blog posts — **not in git**

## Fresh install = full catalogue
`lib/catalogue.json` holds the public catalogue (settings, categories, 90 products, blog posts).
On the first start, when there is no `data/db.json`, the app copies it in, so a new deployment
shows the full website straight away. Product photos are in `public/img/products/`, blog covers
in `public/img/blog/`. Private data (enquiries, analytics, admin password) is never shipped.

## Environment settings
Put them in a `.env` file next to `server.js` (copy `.env.example`; never commit `.env`) or in your
host's environment settings, which take priority.

| Variable | What it does |
|---|---|
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | Cloudflare R2 bucket for photos uploaded in the admin (products, banners, blog covers). When set, uploads go to R2 and nothing is stored on the server. |
| `R2_PUBLIC_URL` | Public address of the bucket (r2.dev URL or custom domain) used to show those photos. |
| `ADMIN_PASSWORD` | Admin password (username `admin`). When set, it is applied on every start. **Set this on Voroa/Render.** |
| `DATA_DIR` | Folder for `db.json` and uploaded photos. Point it at a persistent disk, e.g. `/var/data`. |
| `UPLOADS_DIR` | Optional: separate folder for uploaded photos (default `DATA_DIR/uploads`, or `public/uploads`). |
| `SESSION_SECRET` | Optional: fixed login-session key (otherwise one is generated in `DATA_DIR`). |
| `NODE_ENV=production` | Secure cookies; use behind HTTPS. |
| `PORT` | Port to listen on (default 3000). |

## Deploying on Voroa / Render / Railway
1. Build command `npm install`, start command `npm start`.
2. In **Environment**, add `ADMIN_PASSWORD` (a strong password) and `NODE_ENV=production`.
3. Without a persistent disk, the host resets files on every deploy or restart: the site always
   comes back with the catalogue from `lib/catalogue.json`, but **changes made in the admin
   (new products, edits, enquiries, uploaded photos) are lost**. To keep them, add a **Disk**,
   mount it (e.g. `/var/data`) and set `DATA_DIR=/var/data`.
4. Enquiries are also emailed (FormSubmit), so they are not lost even without a disk.

To refresh `lib/catalogue.json` from a running site, copy its `data/db.json` and keep only
`settings`, `categories`, `categoryImages`, `products` and `posts` (never `admin`, `enquiries`, `analytics`).

## Not in this repository (on purpose)
- `data/db.json` and `data/.secret` (customer enquiries, admin password hash, session key)
- `public/uploads/` (photos uploaded through the admin)
- `public/herbal/` (original full-size product photos)
- `node_modules/`

Back up `data/` and `public/uploads/` (or your `DATA_DIR`) from the server.

Moving to R2 later: set the `R2_*` settings, stop the site, run `node scripts/move-uploads-to-r2.js`
(copies existing `/uploads/` photos to the bucket and updates the database), then start it again.

## Hosting
Runs on a Node host with a persistent disk behind HTTPS (for example with pm2:
`pm2 start server.js --name site` and `pm2 save`). Set `NODE_ENV=production`.
One instance only, since data is a JSON file.
