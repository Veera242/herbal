// First-run defaults. Everything here can be changed from the admin panel.
module.exports = {
  settings: {
    brand: 'Wholesale Raw Herbs',
    tagline: 'Wholesale Herbal & Natural Products Supplier',
    whatsapp: '910000000000',
    phone: '+91 00000 00000',
    email: 'hello@example.com',
    address: 'Your street, Your city, Tamil Nadu',
    hours: 'Monday to Saturday, 10 am to 6 pm',
    announcement: ''
  },
  categories: ['Raw Material', 'Resins and Gums', 'Roots and Rhizomes', 'Barks', 'Seeds and Flowers', 'Whole Herbs', 'Spices and Aromatic Rhizomes', 'Pooja Materials'],
  categoryImages: {
    'Roots and Rhizomes': '/img/site/cat-roots.jpg',
    'Barks': '/img/site/cat-barks.jpg',
    'Pooja Materials': '/img/site/cat-pooja.jpg'
  },
  products: [] // add products in the admin panel, one by one or with Excel bulk upload
};
