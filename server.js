require('./lib/env'); // .env settings first (R2, ADMIN_PASSWORD, ...)
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const store = require('./lib/store');

const app = express();
const prod = process.env.NODE_ENV === 'production';
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
if (prod) app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
  next();
});
// Uploaded photos (may live outside public/ when DATA_DIR/UPLOADS_DIR is set).
app.use('/uploads', express.static(require('./lib/paths').UPLOADS_DIR));
app.use(express.static(path.join(__dirname, 'public')));
const INDIC = ['noto-sans-tamil', 'noto-sans-malayalam', 'noto-sans-telugu', 'noto-sans-devanagari'];
for (const f of ['cormorant-garamond', 'jost', ...INDIC])
  app.use('/fonts/' + f, express.static(path.join(__dirname, 'node_modules', '@fontsource', f)));
// Tamil, Malayalam, Telugu and Hindi text (e.g. regional names in product descriptions) in fonts
// that match Jost, instead of each device's own fonts. One stylesheet; each font file is only
// downloaded by the browser when a page actually contains that script (unicode-range).
const indicCss = INDIC.flatMap((f) => ['300', '500'].map((w) =>
  require('fs').readFileSync(path.join(__dirname, 'node_modules', '@fontsource', f, w + '.css'), 'utf8')
    .replace(/url\(\.\/files\//g, `url(/fonts/${f}/files/`))).join('\n');
app.get('/fonts/indic.css', (req, res) => res.type('css').set('Cache-Control', 'public, max-age=604800').send(indicCss));
app.use(express.urlencoded({ extended: false, limit: '50kb' }));
// Default memory session store: fine for one small server; admin must sign in again after a restart.
app.use(session({
  secret: store.secret(), resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: prod, maxAge: 8 * 3600 * 1000 }
}));

// Cache-busting: /css/site.css -> /css/site.css?v=<content hash>, so browsers and Cloudflare
// always fetch the new file after a deploy (the hash only changes when the file changes).
const assetVersions = {};
for (const f of ['css/site.css', 'css/admin.css', 'js/site.js', 'js/admin.js']) {
  try { assetVersions['/' + f] = crypto.createHash('md5').update(require('fs').readFileSync(path.join(__dirname, 'public', f))).digest('hex').slice(0, 10); } catch (e) {}
}
app.use((req, res, next) => {
  res.locals.asset = (p) => (assetVersions[p] ? `${p}?v=${assetVersions[p]}` : p);
  res.locals.s = store.db.settings;
  res.locals.path = req.path;
  res.locals.cats = store.db.categories;
  res.locals.socialPlatforms = require('./lib/social');
  res.locals.renderDesc = require('./lib/desc').renderDescription;
  // FormSubmit relay settings for the browser (only when no Gmail App Password is configured).
  res.locals.mailRelay = (() => { const m = require('./lib/mailer'); if (m.method() !== 'formsubmit') return ''; const to = m.recipients(m.config().to); return to.length ? to[0] + '|' + to.slice(1).join(',') : ''; })();
  // Address as a Google Maps link.
  res.locals.mapUrl = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(store.db.settings.address || '');
  // Phone number as a tap-to-call link (10-digit Indian numbers get +91).
  res.locals.tel = (() => { const d = String(store.db.settings.phone || '').replace(/\D/g, ''); return d ? 'tel:+' + (d.length === 10 ? '91' + d : d) : ''; })();
  // Escape text, then turn *word* into <em>word</em> (used for editable headings).
  res.locals.rich = (t) => String(t || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])).replace(/\*([^*]+)\*/g, '<em>$1</em>');
  res.locals.catImg = (c) => (store.db.categoryImages || {})[c] || (store.db.products.find((p) => p.category === c && p.visible) || {}).image || '/img/placeholder.svg';
  res.locals.wa = (text) => `https://wa.me/${store.db.settings.whatsapp}?text=${encodeURIComponent(text)}`;
  res.locals.money = (n) => '₹' + Number(n).toLocaleString('en-IN');
  res.locals.csrf = () => {
    if (!req.session.csrf) req.session.csrf = crypto.randomBytes(16).toString('hex');
    return req.session.csrf;
  };
  next();
});

app.use('/admin', require('./routes/admin'));
app.use('/', require('./routes/site'));

app.use((req, res) => res.status(404).render('message', { title: 'Page not found', text: 'The page you asked for does not exist.' }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 400).render('message', { title: 'Something went wrong', text: err.expose || err.code === 'LIMIT_FILE_SIZE' ? err.message : 'Please go back and try again.' });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Store: http://localhost:${port}\nAdmin: http://localhost:${port}/admin`));
