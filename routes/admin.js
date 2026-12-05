const router = require('express').Router();
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const store = require('../lib/store');
const analytics = require('../lib/analytics');
const excel = require('../lib/excel');
const mailer = require('../lib/mailer');
const md = require('../lib/markdown');

const { UPLOADS_DIR: uploadDir } = require('../lib/paths');
fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
const sheetUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
const bannerUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 2 } });

// Decide the file type from its content, not its name.
function imageExt(b) {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}
const bad = (message) => Object.assign(new Error(message), { expose: true });
const removeUpload = (url) => {
  if (url && url.startsWith('/uploads/')) fs.rmSync(path.join(uploadDir, path.basename(url)), { force: true });
};
const checkCsrf = (req, res, next) =>
  req.body && req.body._csrf && req.body._csrf === req.session.csrf
    ? next() : res.status(403).render('message', { title: 'Session expired', text: 'Please go back, refresh the page and try again.' });
const flash = (req, res, to, msg) => { req.session.flash = msg; res.redirect(to); };
const clean = (v, n = 200) => String(v || '').trim().slice(0, n);

const fails = new Map();
router.get('/login', (req, res) => res.render('admin/login', { error: '' }));
router.post('/login', checkCsrf, (req, res, next) => {
  const f = fails.get(req.ip);
  if (f && f.count >= 5 && Date.now() - f.at < 15 * 60000)
    return res.status(429).render('admin/login', { error: 'Too many attempts. Try again in 15 minutes.' });
  const { username, hash } = store.db.admin;
  if (req.body.username !== username || !bcrypt.compareSync(String(req.body.password || ''), hash)) {
    fails.set(req.ip, { count: f && Date.now() - f.at < 15 * 60000 ? f.count + 1 : 1, at: Date.now() });
    return res.status(401).render('admin/login', { error: 'Wrong username or password.' });
  }
  fails.delete(req.ip);
  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.admin = true;
    res.redirect('/admin');
  });
});

router.use((req, res, next) => {
  if (!req.session.admin) return res.redirect('/admin/login');
  res.locals.flash = req.session.flash || '';
  delete req.session.flash;
  res.locals.newCount = store.db.enquiries.filter((e) => !e.done).length;
  res.locals.title = '';
  res.set('Cache-Control', 'no-store');
  next();
});

router.post('/logout', checkCsrf, (req, res) => req.session.destroy(() => res.redirect('/admin/login')));

router.get('/', (req, res) => res.render('admin/dashboard', {
  title: 'Dashboard', a: analytics.summary(30), trend: analytics.summary(14),
  products: store.db.products, enquiries: store.db.enquiries, categories: store.db.categories
}));

router.get('/analytics', (req, res) => {
  const range = [7, 30, 90].includes(Number(req.query.range)) ? Number(req.query.range) : 30;
  res.render('admin/analytics', { title: 'Analytics', a: analytics.summary(range), range });
});

router.get('/products', (req, res) => res.render('admin/products', {
  title: 'Products', products: analytics.summary(30).products, categories: store.db.categories
}));

// Home page banners
const saveImage = (file, old) => {
  const ext = imageExt(file.buffer);
  if (!ext) throw bad('Upload a JPG, PNG or WEBP image.');
  const name = store.id() + '.' + ext;
  fs.writeFileSync(path.join(uploadDir, name), file.buffer);
  removeUpload(old);
  return '/uploads/' + name;
};
// ---- Blog ----
const posts = () => (store.db.posts ||= []);
router.get('/blog', (req, res) => res.render('admin/blog', {
  title: 'Blog', posts: posts().slice().sort((a, b) => String(b.date).localeCompare(String(a.date)))
}));
const blogForm = (res, post) => res.render('admin/blog-form', { title: post ? 'Edit post' : 'New post', post });
router.get('/blog/new', (req, res) => blogForm(res, null));
router.get('/blog/:id/edit', (req, res, next) => { const p = posts().find((x) => x.id === req.params.id); return p ? blogForm(res, p) : next(); });
router.post(['/blog', '/blog/:id'], upload.single('image'), checkCsrf, (req, res, next) => {
  const old = req.params.id && posts().find((x) => x.id === req.params.id);
  if (req.params.id && !old) return next();
  const b = req.body;
  const title = clean(b.title, 140);
  const content = String(b.content || '').trim().slice(0, 50000);
  if (!title || !content) throw bad('Enter a title and the article text.');
  let slug = md.slugify(b.slug || title);
  if (posts().some((x) => x.slug === slug && x !== old)) slug = slug + '-' + store.id().slice(0, 4);
  let image = old ? old.image || '' : '';
  if (req.file) image = saveImage(req.file, image);
  if (b.removeImage) { removeUpload(image); image = ''; }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : new Date().toISOString().slice(0, 10);
  const data = { title, slug, excerpt: clean(b.excerpt, 280), content, image, date, published: !!b.published, updated: new Date().toISOString() };
  if (old) Object.assign(old, data); else posts().push({ id: store.id(), ...data });
  store.save();
  flash(req, res, '/admin/blog', data.published ? 'Post saved and published.' : 'Post saved as a draft (not visible on the website).');
});
router.post('/blog/:id/delete', checkCsrf, (req, res) => {
  const i = posts().findIndex((x) => x.id === req.params.id);
  if (i > -1) { removeUpload(posts()[i].image); posts().splice(i, 1); store.save(); }
  flash(req, res, '/admin/blog', 'Post deleted.');
});

router.get('/banner', (req, res) => res.render('admin/banner', { title: 'Banners' }));
router.post('/banner', bannerUpload.fields([{ name: 'heroImage', maxCount: 1 }, { name: 'ctaImage', maxCount: 1 }]), checkCsrf, (req, res) => {
  const s = store.db.settings;
  const f = req.files || {};
  if (f.heroImage) s.heroImage = saveImage(f.heroImage[0], s.heroImage);
  if (f.ctaImage) s.ctaImage = saveImage(f.ctaImage[0], s.ctaImage);
  if (req.body.resetHero) { removeUpload(s.heroImage); delete s.heroImage; }
  if (req.body.resetCta) { removeUpload(s.ctaImage); delete s.ctaImage; }
  for (const k of ['heroEyebrow', 'heroTitle', 'heroText', 'heroButton', 'ctaTitle', 'ctaText']) s[k] = clean(req.body[k], 300);
  store.save();
  flash(req, res, '/admin/banner', 'Banners saved.');
});

// ---- Bulk upload / export (Excel) ----
const PLACEHOLDER = '/img/placeholder.svg';
const slugFor = (name) => {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
  return store.db.products.some((x) => x.id === slug) || ['new', 'import', 'export.xlsx', 'template.xlsx'].includes(slug) ? slug + '-' + store.id() : slug;
};
const sendXlsx = async (res, name, buf) => {
  res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${name}"` });
  res.send(Buffer.from(buf));
};
router.get('/products/template.xlsx', async (req, res) =>
  sendXlsx(res, 'products-template.xlsx', await excel.buildWorkbook([], { template: true, brand: store.db.settings.brand })));
router.get('/products/export.xlsx', async (req, res) =>
  sendXlsx(res, `products-${new Date().toISOString().slice(0, 10)}.xlsx`, await excel.buildWorkbook(store.db.products, { brand: store.db.settings.brand })));

router.get('/products/import', (req, res) => {
  const pending = req.session.importPreview || null;
  res.render('admin/import', { title: 'Bulk upload', pending, max: excel.MAX_ROWS, count: store.db.products.length });
});
router.post('/products/import', sheetUpload.single('file'), checkCsrf, async (req, res) => {
  if (!req.file) return flash(req, res, '/admin/products/import', 'Choose an Excel (.xlsx) or CSV file to upload.');
  if (!/\.(xlsx|csv)$/i.test(req.file.originalname)) return flash(req, res, '/admin/products/import', 'Please upload an .xlsx or .csv file. Old .xls files: open in Excel and "Save as" .xlsx.');
  const { rows, fileErrors } = await excel.parseProducts(req.file.buffer, req.file.originalname, store.db.products);
  req.session.importPreview = {
    file: String(req.file.originalname).slice(0, 120), rows, fileErrors,
    newCats: [...new Set(rows.filter((r) => r.action !== 'skip').map((r) => r.data.category))].filter((c) => !store.db.categories.includes(c))
  };
  res.redirect('/admin/products/import');
});
router.post('/products/import/cancel', checkCsrf, (req, res) => {
  delete req.session.importPreview;
  res.redirect('/admin/products/import');
});
router.post('/products/import/confirm', checkCsrf, (req, res) => {
  const pending = req.session.importPreview;
  if (!pending) return flash(req, res, '/admin/products/import', 'Nothing to import. Upload a file first.');
  let added = 0, updated = 0, skipped = 0;
  for (const row of pending.rows) {
    if (row.action === 'skip') { skipped++; continue; }
    const d = row.data;
    if (!store.db.categories.includes(d.category)) store.db.categories.push(d.category);
    const given = Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined && v !== null));
    const old = row.matchId && store.db.products.find((x) => x.id === row.matchId);
    if (old) {
      Object.assign(old, given); // blank cells keep the current value
      updated++;
    } else {
      store.db.products.push({ id: slugFor(d.name), ...excel.DEFAULTS, image: PLACEHOLDER, mrp: 0, ...given });
      added++;
    }
  }
  store.save();
  delete req.session.importPreview;
  flash(req, res, '/admin/products', `Import finished: ${added} added, ${updated} updated${skipped ? `, ${skipped} skipped (had errors)` : ''}.`);
});

const form = (res, product) => res.render('admin/product-form', { title: product ? 'Edit product' : 'Add product', product, categories: store.db.categories });
router.get('/products/new', (req, res) => form(res, null));
router.get('/products/:id/edit', (req, res, next) => {
  const p = store.db.products.find((x) => x.id === req.params.id);
  return p ? form(res, p) : next();
});

// multer runs before the CSRF check because it is what parses multipart fields
router.post(['/products', '/products/:id'], upload.single('image'), checkCsrf, (req, res, next) => {
  const old = req.params.id && store.db.products.find((x) => x.id === req.params.id);
  if (req.params.id && !old) return next();
  const b = req.body;
  const price = Number(b.price || 0), mrp = Number(b.mrp || 0); // price 0 = "Price on request"
  if (!clean(b.name) || !(price >= 0) || !(mrp >= 0)) throw bad('Enter a product name. Prices must be numbers (leave empty for "Price on request").');
  if (!store.db.categories.includes(b.category)) throw bad('Choose a category.');
  let image = old ? old.image : '/img/placeholder.svg';
  if (req.file) {
    const ext = imageExt(req.file.buffer);
    if (!ext) throw bad('Upload a JPG, PNG or WEBP image.');
    const name = store.id() + '.' + ext;
    fs.writeFileSync(path.join(uploadDir, name), req.file.buffer);
    removeUpload(image);
    image = '/uploads/' + name;
  }
  const data = {
    name: clean(b.name, 90), category: b.category, price, mrp, size: clean(b.size, 30),
    short: clean(b.short, 140), description: clean(b.description, 2000), image,
    featured: !!b.featured, inStock: !!b.inStock, visible: !!b.visible
  };
  if (old) Object.assign(old, data);
  else {
    const slug = data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
    const id = store.db.products.some((x) => x.id === slug) || slug === 'new' ? slug + '-' + store.id() : slug;
    store.db.products.push({ id, ...data });
  }
  store.save();
  flash(req, res, '/admin/products', 'Product saved.');
});

router.post('/products/:id/delete', checkCsrf, (req, res) => {
  const i = store.db.products.findIndex((x) => x.id === req.params.id);
  if (i > -1) { removeUpload(store.db.products[i].image); store.db.products.splice(i, 1); store.save(); }
  flash(req, res, '/admin/products', 'Product deleted.');
});

router.get('/categories', (req, res) => res.render('admin/categories', { title: 'Categories',
  categories: store.db.categories, products: store.db.products
}));
router.post('/categories', checkCsrf, (req, res) => {
  const name = clean(req.body.name, 40);
  if (!name || store.db.categories.some((c) => c.toLowerCase() === name.toLowerCase()))
    return flash(req, res, '/admin/categories', 'Enter a new, unique category name.');
  store.db.categories.push(name); store.save();
  flash(req, res, '/admin/categories', 'Category added.');
});
router.post('/categories/delete', checkCsrf, (req, res) => {
  if (store.db.products.some((p) => p.category === req.body.name))
    return flash(req, res, '/admin/categories', 'Move or delete the products in this category first.');
  store.db.categories = store.db.categories.filter((c) => c !== req.body.name); store.save();
  flash(req, res, '/admin/categories', 'Category deleted.');
});

router.get('/enquiries', (req, res) => {
  const tab = ['new', 'done', 'all', 'whatsapp'].includes(req.query.tab) ? req.query.tab : 'new';
  const list = tab === 'new' ? store.db.enquiries.filter((e) => !e.done) : tab === 'done' ? store.db.enquiries.filter((e) => e.done) : store.db.enquiries;
  res.render('admin/enquiries', { title: 'Enquiries', tab, enquiries: list, all: store.db.enquiries, leads: (store.db.analytics || {}).leads || [] });
});
router.post('/enquiries/:id/:action', checkCsrf, (req, res) => {
  const e = store.db.enquiries.find((x) => x.id === req.params.id);
  if (e && req.params.action === 'toggle') e.done = !e.done;
  if (e && req.params.action === 'delete') store.db.enquiries = store.db.enquiries.filter((x) => x !== e);
  store.save();
  res.redirect('/admin/enquiries' + (req.query.tab ? '?tab=' + encodeURIComponent(req.query.tab) : ''));
});

router.get('/settings', (req, res) => {
  const c = mailer.config();
  res.render('admin/settings', { title: 'Settings', mail: { to: c.to, user: c.user, hasPass: !!c.pass, fromEnv: !!process.env.SMTP_PASS, ready: mailer.ready(), method: mailer.method() } });
});
router.post('/settings/social', checkCsrf, (req, res) => {
  const s = store.db.settings;
  for (const p of require('../lib/social')) {
    let v = clean(req.body[p.key], 300);
    if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v.replace(/^\/+/, ''); // allow "instagram.com/name"
    if (v && !/^https?:\/\/[^\s"'<>]+\.[^\s"'<>]+$/i.test(v)) return flash(req, res, '/admin/settings#social', `The ${p.label} link does not look like a web address.`);
    s[p.key] = v;
  }
  store.save();
  flash(req, res, '/admin/settings#social', 'Social links saved. The footer icons now open your pages.');
});
router.post('/settings/mail', checkCsrf, (req, res) => {
  const m = (store.db.settings.mail ||= {});
  const to = mailer.recipients(req.body.to);
  if (!to.length) return flash(req, res, '/admin/settings#mail', 'Enter at least one valid email address to receive enquiries.');
  const user = clean(req.body.user, 120);
  if (user && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(user)) return flash(req, res, '/admin/settings#mail', 'The sending Gmail address is not valid.');
  m.to = to.join(', ');
  m.user = user;
  const pass = String(req.body.pass || '').replace(/\s+/g, ''); // Google shows app passwords in groups of 4
  if (pass) m.pass = pass;
  if (req.body.clearPass) delete m.pass;
  store.save();
  flash(req, res, '/admin/settings#mail', 'Email settings saved. Use "Send test email" to check.');
});
router.post('/settings/mail/test', checkCsrf, async (req, res) => {
  if (mailer.method() === 'formsubmit') return flash(req, res, '/admin/settings#mail', 'With FormSubmit, emails are sent from the visitor\'s browser. To test: open the website, send one enquiry from the popup, then check ' + mailer.recipients(mailer.config().to)[0] + ' (and Spam). The first time, click “Activate” in the FormSubmit email, then send one more enquiry.');
  const r = await mailer.sendEnquiry({ name: 'Test enquiry', phone: store.db.settings.phone || '+91 00000 00000', email: '', message: 'This is a test email from the website admin. If you can read this, enquiry emails are working.', source: 'Admin test', date: new Date().toISOString() });
  const to = mailer.recipients(mailer.config().to);
  const msg = r.ok ? `Test email sent to ${to.join(' and ')}. Check the inbox (and Spam).`
    : r.activation ? `Almost done: FormSubmit has sent an "Activate" email to ${to[0]}. Open it, click Activate, then send the test again.`
    : `Test email failed: ${r.error}`;
  flash(req, res, '/admin/settings#mail', msg);
});
router.post('/settings', checkCsrf, (req, res) => {
  const s = store.db.settings;
  const whatsapp = clean(req.body.whatsapp, 20).replace(/\D/g, '');
  if (whatsapp.length < 11) return flash(req, res, '/admin/settings', 'WhatsApp number needs the country code, e.g. 91XXXXXXXXXX.');
  for (const k of ['brand', 'tagline', 'phone', 'email', 'address', 'hours', 'announcement']) s[k] = clean(req.body[k]);
  s.whatsapp = whatsapp;
  store.save();
  flash(req, res, '/admin/settings', 'Settings saved.');
});
router.post('/password', checkCsrf, (req, res) => {
  const { current, next: fresh } = req.body;
  if (!bcrypt.compareSync(String(current || ''), store.db.admin.hash))
    return flash(req, res, '/admin/settings', 'Current password is wrong.');
  if (String(fresh || '').length < 8) return flash(req, res, '/admin/settings', 'New password needs at least 8 characters.');
  store.db.admin.hash = bcrypt.hashSync(fresh, 10); store.save();
  flash(req, res, '/admin/settings', 'Password changed.');
});

module.exports = router;
