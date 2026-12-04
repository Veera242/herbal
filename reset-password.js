// Usage: npm run reset-password -- "NewPassword"   (stop the server first)
const bcrypt = require('bcryptjs');
const store = require('./lib/store');
const password = process.argv[2];
if (!password || password.length < 8) { console.log('Give a password of at least 8 characters.'); process.exit(1); }
store.db.admin.hash = bcrypt.hashSync(password, 10);
store.save();
console.log('Admin password updated.');
