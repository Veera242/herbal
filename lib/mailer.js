// Email notifications for new enquiries (Contact page form + popup form).
// Settings live in Admin → Settings → Email notifications (db.settings.mail).
// Environment variables SMTP_USER / SMTP_PASS / MAIL_TO override them if set (e.g. on the server).
const nodemailer = require('nodemailer');
const store = require('./store');

const DEFAULT_TO = 'enquiryhannahherbs@gmail.com, prasanthveera62@gmail.com';

function config() {
  const m = store.db.settings.mail || {};
  return {
    host: process.env.SMTP_HOST || m.host || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || m.port || 465),
    user: process.env.SMTP_USER || m.user || '',
    pass: process.env.SMTP_PASS || m.pass || '',
    to: process.env.MAIL_TO || m.to || DEFAULT_TO
  };
}

const recipients = (to) => String(to || '').split(/[,;\s]+/).map((x) => x.trim()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
// Gmail SMTP when an App Password is saved; otherwise FormSubmit (free, no password, needs one-time activation).
const method = () => { const c = config(); return c.user && c.pass ? 'smtp' : 'formsubmit'; };
const ready = () => recipients(config().to).length > 0;
const SITE = process.env.SITE_URL || 'https://cgvienna.digilogy.dev';

async function viaFormSubmit(e, c) {
  const [first, ...rest] = recipients(c.to);
  const when = new Date(e.date || Date.now()).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  const body = {
    Name: e.name, Phone: e.phone, Email: e.email || '-', 'Products and quantity': e.message,
    'Sent from': `${e.source || 'Website'} (${when})`,
    _subject: compose(e).subject, _template: 'table', _captcha: 'false'
  };
  if (rest.length) body._cc = rest.join(',');
  if (e.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e.email)) body._replyto = e.email;
  const r = await fetch('https://formsubmit.co/ajax/' + encodeURIComponent(first), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Origin: SITE, Referer: SITE + '/contact' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000)
  });
  const data = await r.json().catch(() => ({}));
  const ok = r.ok && String(data.success) === 'true';
  return ok ? { ok: true } : { ok: false, error: data.message || `FormSubmit returned ${r.status}`, activation: /activat/i.test(data.message || '') };
}

let cached = null, cachedKey = '';
function transport() {
  const c = config();
  const key = [c.host, c.port, c.user, c.pass].join('|');
  if (!cached || key !== cachedKey) {
    cached = nodemailer.createTransport({ host: c.host, port: c.port, secure: c.port === 465, auth: { user: c.user, pass: c.pass } });
    cachedKey = key;
  }
  return cached;
}

const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function compose(e) {
  const brand = store.db.settings.brand || 'Website';
  const when = new Date(e.date || Date.now()).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  const digits = String(e.phone || '').replace(/\D/g, '');
  const wa = 'https://wa.me/' + (digits.length === 10 ? '91' + digits : digits);
  const rows = [
    ['Name', esc(e.name)],
    ['Phone', `<a href="tel:${esc(e.phone)}">${esc(e.phone)}</a> &nbsp;·&nbsp; <a href="${wa}">WhatsApp</a>`],
    ['Email', e.email ? `<a href="mailto:${esc(e.email)}">${esc(e.email)}</a>` : '—'],
    ['Products and quantity', esc(e.message).replace(/\n/g, '<br>')],
    ['Sent from', esc(e.source || 'Website') + ' · ' + esc(when)]
  ];
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;border:1px solid #e5dccb;border-radius:14px;overflow:hidden">
  <div style="background:#173326;color:#f8f4ec;padding:18px 22px"><div style="font-size:12px;letter-spacing:2px;color:#dcc196;text-transform:uppercase">New enquiry</div><div style="font-size:20px;margin-top:4px">${esc(brand)}</div></div>
  <table style="width:100%;border-collapse:collapse;font-size:14px;color:#22251f">${rows.map(([k, v]) => `<tr><td style="padding:12px 22px;border-bottom:1px solid #eee;color:#6a6c61;width:38%;vertical-align:top">${k}</td><td style="padding:12px 22px;border-bottom:1px solid #eee">${v}</td></tr>`).join('')}</table>
  <div style="padding:14px 22px;font-size:12px;color:#6a6c61">Also saved in Admin → Enquiries.</div></div>`;
  const text = `New enquiry - ${brand}\n\nName: ${e.name}\nPhone: ${e.phone}\nEmail: ${e.email || '-'}\nProducts and quantity:\n${e.message}\n\nSent from: ${e.source || 'Website'} (${when})\nWhatsApp: ${wa}`;
  return { subject: `New enquiry from ${e.name} - ${brand}`, html, text };
}

/** Send the enquiry email. Never throws; returns { ok, error?, skipped? }. */
async function sendEnquiry(e) {
  if (!ready()) return { ok: false, skipped: true, error: 'No email address to send enquiries to (Admin → Settings → Email notifications).' };
  const c = config();
  if (method() === 'formsubmit') {
    // FormSubmit blocks server-side requests (Cloudflare), so the visitor's browser sends it (see public/js/site.js).
    if (!e.serverTest) return { ok: true, via: 'browser' };
    try { return await viaFormSubmit(e, c); } catch (err) { return { ok: false, error: err.message }; }
  }
  const { subject, html, text } = compose(e);
  try {
    await transport().sendMail({
      from: `"${(store.db.settings.brand || 'Website').replace(/"/g, '')} Website" <${c.user}>`,
      to: recipients(c.to).join(', '),
      replyTo: e.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e.email) ? e.email : undefined,
      subject, html, text
    });
    return { ok: true };
  } catch (err) {
    console.error('Enquiry email failed:', err.message);
    return { ok: false, error: err.message };
  }
}

module.exports = { sendEnquiry, config, ready, method, recipients, compose, DEFAULT_TO };
