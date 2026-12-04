(() => {
  // Chart tooltips: one floating tip, positioned over the hovered column.
  const tip = document.querySelector('.tip');
  document.querySelectorAll('.col').forEach((col) => {
    col.addEventListener('mouseenter', () => {
      tip.replaceChildren();
      const b = document.createElement('b');
      b.textContent = col.dataset.val;
      tip.append(b, document.createTextNode(col.dataset.tip));
      const bar = col.querySelector('i').getBoundingClientRect();
      const box = col.getBoundingClientRect();
      tip.style.left = box.left + box.width / 2 + 'px';
      tip.style.top = Math.min(bar.top, box.bottom - 2) + 'px';
      tip.hidden = false;
    });
    col.addEventListener('mouseleave', () => { tip.hidden = true; });
  });

  // Image pickers: show the chosen file straight away.
  document.querySelectorAll('.drop input[type=file]').forEach((input) => {
    input.addEventListener('change', () => {
      const f = input.files && input.files[0];
      if (!f) return;
      const img = input.closest('.drop').querySelector('img');
      if (!img) return; // e.g. the Excel upload box has no photo preview
      img.src = URL.createObjectURL(f);
      const target = input.dataset.preview && document.querySelector(input.dataset.preview);
      if (target) target.src = img.src;
    });
  });

  // Live text preview for banner fields.
  document.querySelectorAll('[data-live]').forEach((field) => {
    const out = document.querySelector(field.dataset.live);
    const render = () => {
      const esc = field.value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      out.innerHTML = (esc || field.placeholder).replace(/\*([^*]+)\*/g, '<em>$1</em>');
    };
    field.addEventListener('input', render);
  });

  // Product list: instant search and category filter.
  const q = document.querySelector('#filter-q');
  const cat = document.querySelector('#filter-cat');
  const rows = document.querySelectorAll('[data-search]');
  const filter = () => {
    const term = (q.value || '').toLowerCase();
    let shown = 0;
    rows.forEach((r) => {
      const ok = r.dataset.search.includes(term) && (!cat.value || r.dataset.cat === cat.value);
      r.hidden = !ok; if (ok) shown++;
    });
    const none = document.querySelector('#no-match');
    if (none) none.hidden = shown > 0;
  };
  if (q && cat) { q.addEventListener('input', filter); cat.addEventListener('change', filter); }

  // Bulk upload: show the chosen file name and allow drag and drop.
  const sheet = document.querySelector('.sheet-drop');
  if (sheet) {
    const input = sheet.querySelector('input[type=file]');
    const label = sheet.querySelector('.file-name');
    const show = () => { if (input.files[0]) label.textContent = input.files[0].name; };
    input.addEventListener('change', show);
    ['dragenter', 'dragover'].forEach((t) => sheet.addEventListener(t, (e) => { e.preventDefault(); sheet.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((t) => sheet.addEventListener(t, () => sheet.classList.remove('over')));
    sheet.addEventListener('drop', (e) => { e.preventDefault(); if (e.dataTransfer.files.length) { input.files = e.dataTransfer.files; show(); } });
  }
})();
