// Lightweight, privacy-friendly analytics kept in the JSON store.
// Counts per day only (no cookies, no IP addresses stored).
const store = require('./store');

const KEEP_DAYS = 400;
const MAX_LEADS = 1000;
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
const dayKey = (d = new Date()) => fmt.format(d); // YYYY-MM-DD in India time

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless|lighthouse|curl|wget|python|axios|node-fetch/i;
const isBot = (ua) => !ua || BOT.test(ua);

function data() {
  const db = store.db;
  if (!db.analytics) db.analytics = { days: {}, leads: [] };
  return db.analytics;
}
function today() {
  const a = data();
  const k = dayKey();
  return (a.days[k] ||= { visits: 0, views: {}, wa: {}, qty: {} });
}
function prune() {
  const a = data();
  const cutoff = dayKey(new Date(Date.now() - KEEP_DAYS * 864e5));
  for (const k of Object.keys(a.days)) if (k < cutoff) delete a.days[k];
  if (a.leads.length > MAX_LEADS) a.leads.length = MAX_LEADS;
}

function visit() { today().visits++; store.saveSoon(); }
function view(id) { const d = today(); d.views[id] = (d.views[id] || 0) + 1; store.saveSoon(); }
function enquiry(id, qty, unit) {
  const d = today();
  const key = id || '_general';
  d.wa[key] = (d.wa[key] || 0) + 1;
  if (id && qty > 0) d.qty[id] = (d.qty[id] || 0) + qty;
  const p = id && store.db.products.find((x) => x.id === id);
  data().leads.unshift({ date: new Date().toISOString(), id: id || '', name: p ? p.name : 'General enquiry', qty: qty || 0, unit: unit || '' });
  prune();
  store.saveSoon();
}

const sum = (o) => Object.values(o || {}).reduce((t, n) => t + n, 0);

// Summary for the last `range` days (inclusive of today) plus the period before it.
function summary(range = 30) {
  const a = data();
  const days = [];
  for (let i = range - 1; i >= 0; i--) {
    const key = dayKey(new Date(Date.now() - i * 864e5));
    const d = a.days[key] || {};
    days.push({ key, visits: d.visits || 0, views: sum(d.views), wa: sum(d.wa) });
  }
  const prev = { visits: 0, views: 0, wa: 0 };
  for (let i = range; i < range * 2; i++) {
    const d = a.days[dayKey(new Date(Date.now() - i * 864e5))] || {};
    prev.visits += d.visits || 0; prev.views += sum(d.views); prev.wa += sum(d.wa);
  }
  const byProduct = {};
  const from = days[0].key;
  for (const [key, d] of Object.entries(a.days)) {
    if (key < from) continue;
    for (const [id, n] of Object.entries(d.views || {})) (byProduct[id] ||= { views: 0, wa: 0, qty: 0 }).views += n;
    for (const [id, n] of Object.entries(d.wa || {})) (byProduct[id] ||= { views: 0, wa: 0, qty: 0 }).wa += n;
    for (const [id, n] of Object.entries(d.qty || {})) (byProduct[id] ||= { views: 0, wa: 0, qty: 0 }).qty += n;
  }
  const totals = days.reduce((t, d) => ({ visits: t.visits + d.visits, views: t.views + d.views, wa: t.wa + d.wa }), { visits: 0, views: 0, wa: 0 });
  const products = store.db.products.map((p) => ({ ...p, stats: byProduct[p.id] || { views: 0, wa: 0, qty: 0 } }));
  const categories = store.db.categories.map((c) => {
    const list = products.filter((p) => p.category === c);
    return { name: c, views: list.reduce((t, p) => t + p.stats.views, 0), wa: list.reduce((t, p) => t + p.stats.wa, 0) };
  });
  const general = (byProduct._general || {}).wa || 0;
  const leads = a.leads.filter((l) => dayKey(new Date(l.date)) >= from);
  return { range, days, totals, prev, products, categories, general, leads };
}

module.exports = { isBot, visit, view, enquiry, summary, dayKey };
