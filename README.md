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

## Not in this repository (on purpose)
- `data/db.json` and `data/.secret` (customer enquiries, admin password hash, session key)
- `public/uploads/` (photos uploaded through the admin)
- `public/herbal/` (original full-size product photos)
- `node_modules/`

A fresh install starts with the categories and no products; add products in the admin
(one by one or with Excel bulk upload). Back up `data/` and `public/uploads/` from the server.

## Hosting
Runs on a Node host with a persistent disk behind HTTPS (for example with pm2:
`pm2 start server.js --name site` and `pm2 save`). Set `NODE_ENV=production`.
One instance only, since data is a JSON file.
