// Small JSON file store. Swap these functions for MySQL/MongoDB later if needed.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const seed = require('./seed');
const { DATA_DIR } = require('./paths');

const dir = DATA_DIR;
const file = path.join(dir, 'db.json');
fs.mkdirSync(dir, { recursive: true });

let db;
function save() {
  fs.writeFileSync(file + '.tmp', JSON.stringify(db, null, 2));
  fs.renameSync(file + '.tmp', file);
}
// Batch frequent small writes (analytics) into one save every few seconds.
let timer = null;
function saveSoon() {
  if (timer) return;
  timer = setTimeout(() => { timer = null; save(); }, 5000);
}
process.on('SIGINT', () => { if (timer) save(); process.exit(0); });
process.on('SIGTERM', () => { if (timer) save(); process.exit(0); });
function load() {
  if (fs.existsSync(file)) {
    db = JSON.parse(fs.readFileSync(file, 'utf8'));
  } else {
    // First run: start from the shipped catalogue (lib/catalogue.json via lib/seed.js).
    const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(6).toString('base64url');
    db = { ...JSON.parse(JSON.stringify(seed)), admin: { username: 'admin', hash: bcrypt.hashSync(password, 10) }, enquiries: [] };
    save();
    if (process.env.ADMIN_PASSWORD) console.log('\n  First run. Admin login: username "admin", password from ADMIN_PASSWORD.\n');
    else {
      console.log('\n  First run. Admin login (note it down):');
      console.log('  username: admin\n  password: ' + password + '\n');
    }
  }
  // If ADMIN_PASSWORD is set (e.g. in the host's environment settings), it is always the admin password.
  // This keeps admin login working on hosts that reset files on every deploy.
  const envPw = process.env.ADMIN_PASSWORD;
  if (envPw && !bcrypt.compareSync(envPw, db.admin.hash)) {
    db.admin.hash = bcrypt.hashSync(envPw, 10);
    save();
    console.log('  Admin password set from ADMIN_PASSWORD.');
  }
}
function secret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const f = path.join(dir, '.secret');
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32).toString('hex'));
  return fs.readFileSync(f, 'utf8');
}
load();
module.exports = { get db() { return db; }, save, saveSoon, secret, id: () => crypto.randomBytes(5).toString('hex') };
