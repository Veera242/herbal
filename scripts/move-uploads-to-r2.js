// One-off: copy photos already uploaded on this server (/uploads/...) to the R2 bucket,
// point the database at the R2 addresses, then move the local files out of the website
// into a backup folder. Run with the site stopped:  node scripts/move-uploads-to-r2.js
require('../lib/env');
const fs = require('fs');
const path = require('path');
const storage = require('../lib/storage');
const { UPLOADS_DIR, DATA_DIR } = require('../lib/paths');
if (!storage.r2) { console.error('R2 settings missing (.env). Nothing done.'); process.exit(1); }

const store = require('../lib/store');
const db = store.db;
const moved = new Map(); // /uploads/x.jpg -> https://.../uploads/x.jpg
const ext = (n) => (path.extname(n).slice(1).toLowerCase().replace('jpeg', 'jpg'));

(async () => {
  const urls = new Set();
  const walk = (o) => { for (const k in o) { const v = o[k];
    if (typeof v === 'string' && /^\/uploads\/[\w.-]+$/.test(v)) urls.add(v); else if (v && typeof v === 'object') walk(v); } };
  walk({ products: db.products, settings: db.settings, posts: db.posts, categoryImages: db.categoryImages });
  for (const u of urls) {
    const file = path.join(UPLOADS_DIR, path.basename(u));
    if (!fs.existsSync(file)) { console.warn('missing on disk, left as is:', u); continue; }
    const url = await storage.put(path.basename(u), fs.readFileSync(file), ext(u));
    const check = await fetch(url, { method: 'HEAD' });
    if (!check.ok) throw new Error(`Uploaded but not reachable (${check.status}): ${url}`);
    moved.set(u, url);
    console.log('uploaded', u, '->', url);
  }
  const fix = (o) => { for (const k in o) { const v = o[k];
    if (typeof v === 'string' && moved.has(v)) o[k] = moved.get(v); else if (v && typeof v === 'object') fix(v); } };
  fix(db.products); fix(db.settings); fix(db.posts || []); fix(db.categoryImages || {});
  store.save();
  console.log(`Database updated: ${moved.size} photo(s) now served from R2.`);

  // Move every local upload (used or not) out of the website folder.
  const files = fs.existsSync(UPLOADS_DIR) ? fs.readdirSync(UPLOADS_DIR).filter((f) => !f.startsWith('.')) : [];
  if (files.length) {
    const bak = path.join(DATA_DIR, 'uploads-backup-' + new Date().toISOString().slice(0, 10));
    fs.mkdirSync(bak, { recursive: true });
    for (const f of files) fs.renameSync(path.join(UPLOADS_DIR, f), path.join(bak, f));
    console.log(`Moved ${files.length} local file(s) to ${bak} (not served; delete it once you have checked the site).`);
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
