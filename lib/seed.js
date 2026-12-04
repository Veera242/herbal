// First-run data for a fresh install: the public catalogue (settings, categories, products, blog posts)
// from lib/catalogue.json. Private data (enquiries, analytics, admin password) is never shipped.
// Everything can be changed afterwards in the admin panel.
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, 'catalogue.json');
const fallback = {
  settings: { brand: 'Wholesale Raw Herbs', tagline: 'Wholesale Herbal & Natural Products Supplier', whatsapp: '910000000000', phone: '', email: '', address: '', hours: '', announcement: '' },
  categories: ['Raw Material', 'Resins and Gums', 'Roots and Rhizomes', 'Barks', 'Seeds and Flowers', 'Whole Herbs', 'Spices and Aromatic Rhizomes', 'Pooja Materials'],
  categoryImages: {}, products: [], posts: []
};
module.exports = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback;
