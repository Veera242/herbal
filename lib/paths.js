// Where the app keeps its changing files. Defaults suit a normal server (data/ and public/uploads/
// inside the project). On hosts with a separate persistent disk (Voroa, Render, Railway…) set
// DATA_DIR to the disk's mount path, e.g. DATA_DIR=/var/data: data and uploaded photos then live there.
const path = require('path');
const root = path.join(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data');
const UPLOADS_DIR = process.env.UPLOADS_DIR ? path.resolve(process.env.UPLOADS_DIR)
  : process.env.DATA_DIR ? path.join(DATA_DIR, 'uploads') : path.join(root, 'public', 'uploads');
module.exports = { DATA_DIR, UPLOADS_DIR };
