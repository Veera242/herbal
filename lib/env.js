// Loads KEY=value lines from .env (next to server.js) into process.env.
// Real environment variables (e.g. set in the hosting dashboard) always win.
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', '.env');
let text = '';
try { text = fs.readFileSync(file, 'utf8'); } catch (e) { /* no .env file: fine */ }
for (const line of text.split(/\r?\n/)) {
  const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
  if (!m || line.trim().startsWith('#')) continue;
  let v = m[2];
  if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1);
  if (process.env[m[1]] === undefined) process.env[m[1]] = v;
}
