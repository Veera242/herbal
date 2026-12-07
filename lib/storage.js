// Where photos uploaded in the admin are kept.
// With R2_* settings (see .env.example) they go to a Cloudflare R2 bucket and the website shows
// them from R2_PUBLIC_URL, so nothing is stored on the server. Without them (e.g. local
// development) they are saved in UPLOADS_DIR and served from /uploads/.
const fs = require('fs');
const path = require('path');
const { UPLOADS_DIR } = require('./paths');

const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env;
const PUBLIC = String(process.env.R2_PUBLIC_URL || '').replace(/\/+$/, '');
const r2 = !!(R2_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && R2_BUCKET && PUBLIC);
const PREFIX = 'uploads/';
const TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml', gif: 'image/gif' };

let client;
const aws = async () => {
  if (!client) {
    const { AwsClient } = await import('aws4fetch');
    client = new AwsClient({ accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY, service: 's3', region: 'auto' });
  }
  return client;
};
const objectUrl = (key) => `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET}/${key.split('/').map(encodeURIComponent).join('/')}`;

async function put(name, buffer, ext) {
  const res = await (await aws()).fetch(objectUrl(PREFIX + name), {
    method: 'PUT', body: buffer,
    headers: { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': 'public, max-age=31536000, immutable' }
  });
  if (!res.ok) throw Object.assign(new Error(`Photo upload to storage failed (${res.status}). Please try again.`), { expose: true });
  return `${PUBLIC}/${PREFIX}${name}`;
}

// Saves a photo and returns the address to store in the database.
async function save(buffer, ext, name) {
  name = name || require('crypto').randomBytes(8).toString('hex') + '.' + ext;
  if (r2) return put(name, buffer, ext);
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.writeFileSync(path.join(UPLOADS_DIR, name), buffer);
  return '/uploads/' + name;
}

// Deletes a photo this app uploaded earlier. Other addresses (shipped /img/ photos,
// links typed in Excel) are left alone. Never throws: a leftover file is harmless.
async function remove(url) {
  if (!url) return;
  try {
    if (url.startsWith('/uploads/')) fs.rmSync(path.join(UPLOADS_DIR, path.basename(url)), { force: true });
    else if (r2 && url.startsWith(PUBLIC + '/' + PREFIX)) {
      await (await aws()).fetch(objectUrl(url.slice(PUBLIC.length + 1)), { method: 'DELETE' });
    }
  } catch (e) { console.error('Could not delete old photo', url, e.message); }
}

module.exports = { save, remove, put, r2, PUBLIC, TYPES };
