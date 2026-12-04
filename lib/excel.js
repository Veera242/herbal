// Excel / CSV import and export for products.
const { Readable } = require('stream');
const ExcelJS = require('exceljs');

const MAX_ROWS = 1000;

// Column order used for the template and the export. `key` is the internal field.
const COLUMNS = [
  { header: 'ID', key: 'id', width: 22, note: 'Leave empty for new products. Filled in when you export, so re-uploading updates the same product.' },
  { header: 'Name', key: 'name', width: 32, required: true, note: 'Product name (required).' },
  { header: 'Category', key: 'category', width: 24, required: true, note: 'Category name (required). A new category is created if it does not exist.' },
  { header: 'Price', key: 'price', width: 12, note: 'Starting price in rupees, numbers only. Example: 320. Leave empty (or 0) to show "Price on request".' },
  { header: 'Unit', key: 'size', width: 14, note: 'Example: per kg, per litre, per piece. Default: per kg' },
  { header: 'Short description', key: 'short', width: 40, note: 'One line shown on product cards.' },
  { header: 'Description', key: 'description', width: 50, note: 'Full description shown on the product page.' },
  { header: 'Image URL', key: 'image', width: 34, note: 'Optional. An https:// link to a photo. Leave empty to keep the current photo (add photos later in Edit product).' },
  { header: 'Featured', key: 'featured', width: 11, note: 'Yes or No. Shows the product on the home page. Default: No' },
  { header: 'In stock', key: 'inStock', width: 11, note: 'Yes or No. Default: Yes' },
  { header: 'Visible', key: 'visible', width: 11, note: 'Yes or No. Hidden products stay in the admin only. Default: Yes' }
];

// Header aliases so files with slightly different headings still import.
const ALIASES = {
  id: ['id', 'product id', 'sku'],
  name: ['name', 'product', 'product name', 'title'],
  category: ['category', 'categories', 'type'],
  price: ['price', 'starting price', 'rate', 'price (₹)', 'price (rs)', 'selling price'],
  size: ['unit', 'size', 'pack size', 'price basis', 'per'],
  short: ['short description', 'short', 'short line', 'summary'],
  description: ['description', 'details', 'long description'],
  image: ['image url', 'image', 'photo', 'photo url', 'image link'],
  featured: ['featured', 'home page', 'show on home page', 'popular'],
  inStock: ['in stock', 'instock', 'stock', 'available'],
  visible: ['visible', 'show', 'published', 'active']
};

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const clean = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

function cellText(cell) {
  const v = cell.value;
  if (v == null) return '';
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((t) => t.text).join('');
    if (v.hyperlink) return typeof v.text === 'string' && v.text ? v.text : v.hyperlink;
    if ('result' in v) return v.result == null ? '' : String(v.result);
    if (v instanceof Date) return v.toISOString().slice(0, 10);
  }
  return String(v);
}

function toBool(raw, fallback) {
  const t = norm(raw);
  if (!t) return { value: fallback };
  if (['yes', 'y', 'true', '1', 'on', 'ok'].includes(t)) return { value: true };
  if (['no', 'n', 'false', '0', 'off'].includes(t)) return { value: false };
  return { value: fallback, error: `"${raw}" is not Yes or No` };
}

async function readWorkbook(buffer, filename) {
  const wb = new ExcelJS.Workbook();
  const isCsv = /\.csv$/i.test(filename || '') || buffer.subarray(0, 2).toString() !== 'PK';
  if (isCsv) await wb.csv.read(Readable.from(buffer.toString('utf8').replace(/^﻿/, '')));
  else await wb.xlsx.load(buffer);
  // Use the first sheet that has a "Name" style header.
  for (const ws of wb.worksheets) {
    for (let r = 1; r <= Math.min(ws.rowCount, 10); r++) {
      const heads = [];
      ws.getRow(r).eachCell({ includeEmpty: true }, (c, col) => { heads[col] = norm(cellText(c)); });
      const map = {};
      heads.forEach((h, col) => {
        for (const [key, names] of Object.entries(ALIASES)) if (h && names.includes(h) && !(key in map)) map[key] = col;
      });
      if ('name' in map && ('price' in map || 'category' in map)) return { ws, headerRow: r, map };
    }
  }
  return null;
}

/**
 * Parse an uploaded file into rows ready to import.
 * Returns { rows, fileErrors } where each row is { line, data, errors[], action, matchId }.
 */
async function parseProducts(buffer, filename, existing) {
  let found;
  try { found = await readWorkbook(buffer, filename); } catch (e) {
    return { rows: [], fileErrors: ['This file could not be read. Please upload an .xlsx or .csv file (use the template).'] };
  }
  if (!found) return { rows: [], fileErrors: ['Could not find the heading row. The sheet needs at least "Name" and "Category" columns. Download the template to see the format.'] };
  const { ws, headerRow, map } = found;
  const missing = ['name', 'category'].filter((k) => !(k in map));
  if (missing.length) return { rows: [], fileErrors: [`Missing column(s): ${missing.map((k) => COLUMNS.find((c) => c.key === k).header).join(', ')}.`] };

  const byId = new Map(existing.map((p) => [p.id, p]));
  const byName = new Map(existing.map((p) => [norm(p.name), p]));
  const seen = new Map();
  const rows = [];
  const fileErrors = [];

  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const get = (key) => (key in map ? cellText(row.getCell(map[key])).trim() : '');
    const raw = Object.fromEntries(Object.keys(ALIASES).map((k) => [k, get(k)]));
    if (!Object.values(raw).some(Boolean)) continue; // blank line
    if (rows.length >= MAX_ROWS) { fileErrors.push(`Only the first ${MAX_ROWS} products are read. Split larger files.`); break; }

    const errors = [];
    const name = clean(raw.name, 90);
    const category = clean(raw.category, 40);
    const priceText = raw.price.replace(/[₹,\s]|rs\.?|inr/gi, '');
    const price = Number(priceText);
    if (!name) errors.push('Name is empty');
    if (!category) errors.push('Category is empty');
    if (priceText && /^(on request|por|na|-)$/i.test(raw.price.trim())) { /* treated as on request */ }
    else if (priceText && (!Number.isFinite(price) || price < 0)) errors.push(`Price "${raw.price}" is not a number`);

    // Optional fields stay undefined when the cell is blank: new products get defaults,
    // existing products keep their current value.
    let size = clean(raw.size, 30) || undefined;
    if (size && /^[a-z]+$/i.test(size)) size = 'per ' + size.toLowerCase(); // "kg" -> "per kg"

    let image = clean(raw.image, 500) || undefined;
    if (image && !/^https:\/\/[^\s"'<>]+$/i.test(image) && !/^\/(uploads|img)\/[\w./-]+$/.test(image)) {
      errors.push('Image URL must start with https://');
      image = undefined;
    }

    const featured = toBool(raw.featured, undefined);
    const inStock = toBool(raw.inStock, undefined);
    const visible = toBool(raw.visible, undefined);
    for (const b of [featured, inStock, visible]) if (b.error) errors.push(b.error);

    // Match an existing product: by ID first, then by name.
    const id = clean(raw.id, 80);
    let match = id && byId.get(id);
    if (id && !match) errors.push(`No product with ID "${id}" (clear the ID to add it as new)`);
    if (!match && name) match = byName.get(norm(name));

    const key = match ? 'id:' + match.id : 'name:' + norm(name);
    if (name && seen.has(key)) errors.push(`Same product as line ${seen.get(key)}`);
    else if (name) seen.set(key, r);

    rows.push({
      line: r,
      errors,
      action: errors.length ? 'skip' : match ? 'update' : 'new',
      matchId: match ? match.id : '',
      data: {
        name, category, price: !priceText || /^(on request|por|na|-)$/i.test(raw.price.trim()) ? (priceText ? 0 : undefined) : Number.isFinite(price) ? Math.round(price * 100) / 100 : undefined, size,
        short: clean(raw.short, 140) || undefined, description: String(raw.description || '').trim().slice(0, 2000) || undefined,
        image, featured: featured.value, inStock: inStock.value, visible: visible.value
      }
    });
  }
  if (!rows.length && !fileErrors.length) fileErrors.push('No product rows found under the heading row.');
  return { rows, fileErrors };
}

const yes = (b) => (b ? 'Yes' : 'No');

/** Build an .xlsx: the template (with a sample row) or an export of the given products. */
async function buildWorkbook(products, { template = false, brand = 'Store' } = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = brand;
  const ws = wb.addWorksheet('Products', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }));
  const head = ws.getRow(1);
  head.height = 22;
  head.eachCell((cell, col) => {
    const c = COLUMNS[col - 1];
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: c.required ? 'FF173326' : 'FF2F5A43' } };
    cell.alignment = { vertical: 'middle' };
    cell.note = c.note;
  });
  const list = template
    ? [{ id: '', name: 'Black Pepper (sample - replace me)', category: 'Spices and Aromatic Rhizomes', price: 640, size: 'per kg',
         short: 'Raw herbal material, supplied in bulk.', description: 'Whole dried black pepper.',
         image: '', featured: false, inStock: true, visible: true }]
    : products;
  for (const p of list) {
    ws.addRow({
      id: p.id, name: p.name, category: p.category, price: p.price > 0 ? p.price : '', size: p.size, short: p.short,
      description: p.description, image: /^https:\/\//.test(p.image || '') ? p.image : '',
      featured: yes(p.featured), inStock: yes(p.inStock), visible: yes(p.visible)
    });
  }
  // Yes/No dropdowns for the flag columns.
  for (const key of ['featured', 'inStock', 'visible']) {
    const col = COLUMNS.findIndex((c) => c.key === key) + 1;
    for (let r = 2; r <= Math.max(list.length + 1, 300); r++) {
      ws.getCell(r, col).dataValidation = { type: 'list', allowBlank: true, formulae: ['"Yes,No"'] };
    }
  }

  const help = wb.addWorksheet('How to use');
  help.columns = [{ width: 22 }, { width: 90 }];
  help.addRow(['Bulk upload', 'Fill one product per row in the "Products" sheet, save, then upload it in Admin → Products → Bulk upload.']).font = { bold: true };
  help.addRow(['', 'You will see a preview first. Nothing is saved until you click "Import".']);
  help.addRow([]);
  for (const c of COLUMNS) help.addRow([c.header + (c.required ? ' *' : ''), c.note]);
  help.addRow([]);
  help.addRow(['Updating products', 'Export your products, change prices or details, and upload the same file. Rows with an ID update that product; rows without an ID are matched by name, otherwise added as new.']);
  help.addRow(['Deleting', 'Products are never deleted by an upload. Delete them in the admin, or set Visible to No to hide them.']);
  help.getColumn(2).alignment = { wrapText: true, vertical: 'top' };
  help.getColumn(1).font = { bold: true };

  return wb.xlsx.writeBuffer();
}

// Defaults for blank optional cells on NEW products.
const DEFAULTS = { price: 0, size: 'per kg', short: '', description: '', featured: false, inStock: true, visible: true };

module.exports = { parseProducts, buildWorkbook, MAX_ROWS, DEFAULTS };
