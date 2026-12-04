const fs = require('fs');
const path = require('path');
const router = require('express').Router();
const store = require('../lib/store');
const analytics = require('../lib/analytics');
const mailer = require('../lib/mailer');
const md = require('../lib/markdown');

// Count a visit when a public page is served successfully to a real browser.
router.use((req, res, next) => {
  if (req.method === 'GET' && !analytics.isBot(req.get('user-agent'))) {
    res.on('finish', () => { if (res.statusCode === 200 && /html/.test(res.get('Content-Type') || '')) analytics.visit(); });
  }
  next();
});

// Beacon from the WhatsApp enquiry buttons.
const beacons = new Map();
router.post('/t', (req, res) => {
  res.status(204).end();
  if (analytics.isBot(req.get('user-agent'))) return;
  const recent = (beacons.get(req.ip) || []).filter((t) => Date.now() - t < 600000);
  if (recent.length >= 40) return;
  beacons.set(req.ip, [...recent, Date.now()]);
  const id = String(req.body.id || '').slice(0, 80);
  const product = id && store.db.products.find((p) => p.id === id);
  const qty = Math.min(Math.max(Math.round(Number(req.body.qty) || 0), 0), 100000);
  analytics.enquiry(product ? product.id : '', product ? qty : 0, String(req.body.unit || '').slice(0, 20));
});

const visible = () => store.db.products.filter((p) => p.visible);

// Small thumbnail for the banner collage when one exists (public/img/products/thumb/<file>).
const thumbCache = new Map();
const thumbOf = (src) => {
  if (!thumbCache.has(src)) {
    const m = /^\/img\/products\/([\w.-]+\.jpg)$/.exec(src || '');
    const t = m && path.join(__dirname, '..', 'public', 'img', 'products', 'thumb', m[1]);
    thumbCache.set(src, t && fs.existsSync(t) ? `/img/products/thumb/${m[1]}` : src);
  }
  return thumbCache.get(src);
};
const NOT_IN_COLLAGE = ['img-20251011-wa0004'];

router.get('/', (req, res) => {
  const featured = visible().filter((p) => p.featured).slice(0, 8);
  const counts = Object.fromEntries(store.db.categories.map((c) => [c, visible().filter((p) => p.category === c).length]));
  // Banner collage: featured products first, then the rest spread across categories.
  const withPhoto = visible().filter((p) => p.image && !/placeholder/.test(p.image) && !NOT_IN_COLLAGE.includes(p.id));
  const rest = withPhoto.filter((p) => !p.featured);
  const pool = [...withPhoto.filter((p) => p.featured), ...rest.filter((_, i) => i % 3 === 0), ...rest.filter((_, i) => i % 3 === 1), ...rest.filter((_, i) => i % 3 === 2)];
  const collage = pool.slice(0, 24).map((p) => ({ src: thumbOf(p.image), name: p.name }));
  res.render('home', { title: 'Home', featured, categories: store.db.categories, counts, collage, latestPosts: published().slice(0, 6) });
});

router.get('/about', (req, res) => res.render('about', { title: 'About us' }));

// Blog
const published = () => (store.db.posts || []).filter((p) => p.published).sort((a, b) => String(b.date).localeCompare(String(a.date)));
router.get('/blog', (req, res) => res.render('blog', { title: 'Blog', posts: published(), minutes: md.readingMinutes }));
router.get('/blog/:slug', (req, res, next) => {
  const list = published();
  const post = list.find((p) => p.slug === req.params.slug);
  if (!post) return next();
  const more = list.filter((p) => p !== post).slice(0, 3);
  res.render('post', { title: post.title, post, html: md.render(post.content), minutes: md.readingMinutes(post.content), more });
});


router.get('/products', (req, res) => {
  const category = String(req.query.category || '');
  const q = String(req.query.q || '').trim();
  const products = visible().filter((p) =>
    (!category || p.category === category) &&
    (!q || (p.name + ' ' + p.short).toLowerCase().includes(q.toLowerCase())));
  res.render('products', { title: 'Products', products, categories: store.db.categories, category, q });
});

router.get('/products/:id', (req, res, next) => {
  const product = visible().find((p) => p.id === req.params.id);
  if (!product) return next();
  if (!analytics.isBot(req.get('user-agent'))) analytics.view(product.id);
  const related = visible().filter((p) => p.category === product.category && p.id !== product.id).slice(0, 4);
  res.render('product', { title: product.name, product, related });
});

router.get('/contact', (req, res) => res.render('contact', { title: 'Contact us', sent: req.query.sent === '1', error: '' }));

const hits = new Map();
router.post('/contact', (req, res) => {
  const ajax = /json/.test(req.get('accept') || '');
  const done = () => (ajax ? res.json({ ok: true }) : res.redirect('/contact?sent=1'));
  const field = (k, n) => String(req.body[k] || '').trim().slice(0, n);
  if (field('website', 100)) return done(); // honeypot for bots
  const e = { name: field('name', 80), phone: field('phone', 20), email: field('email', 100), message: field('message', 1000) };
  const fail = (error) => (ajax
    ? res.status(400).json({ ok: false, error })
    : res.status(400).render('contact', { title: 'Contact us', sent: false, error }));
  if (!e.name || !e.message || !/^[+\d][\d\s-]{7,}$/.test(e.phone)) return fail('Please enter your name, a valid phone number and what you need.');
  const recent = (hits.get(req.ip) || []).filter((t) => Date.now() - t < 600000);
  if (recent.length >= 5) return fail('Too many messages. Please try again in a few minutes.');
  hits.set(req.ip, [...recent, Date.now()]);
  const entry = { id: store.id(), ...e, source: field('source', 40) || 'Contact page', date: new Date().toISOString(), done: false };
  store.db.enquiries.unshift(entry);
  store.save();
  done();
  // Email the team in the background (the visitor does not wait for it).
  mailer.sendEnquiry(entry).then((r) => { entry.emailed = r.ok; if (!r.ok) entry.emailError = r.error; store.saveSoon(); });
});

module.exports = router;
