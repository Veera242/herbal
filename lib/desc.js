// Product descriptions: plain text, with support for tables pasted from Word/Excel/Sheets.
// Lines containing a TAB become table rows ("Label<TAB>Details"); a short line right before a
// table becomes its heading; other lines become paragraphs. Everything is HTML-escaped.
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const HEADER = /^(product information|information|particulars|details|field|parameter)$/i;

function renderDescription(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, ''));
  const out = [];
  let i = 0, para = [];
  const flush = () => { if (para.length) { out.push('<p>' + para.map(esc).join('<br>') + '</p>'); para = []; } };
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { flush(); i++; continue; }
    if (line.includes('\t')) {
      // a short title line just before the table becomes its heading
      if (para.length === 1 && para[0].length <= 80) { out.push('<h3 class="desc-title">' + esc(para[0]) + '</h3>'); para = []; } else flush();
      const rows = [];
      while (i < lines.length && (lines[i].includes('\t') || (!lines[i].trim() && i + 1 < lines.length && lines[i + 1].includes('\t')))) {
        if (lines[i].trim()) rows.push(lines[i].split('\t').map((c) => c.trim()));
        i++;
      }
      let head = '';
      if (rows.length > 1 && rows[0].every((c) => HEADER.test(c) || !c)) head = '<thead><tr>' + rows.shift().map((c) => '<th>' + esc(c) + '</th>').join('') + '</tr></thead>';
      const body = rows.map((r) => '<tr>' + (r.length === 1
        ? '<td colspan="2">' + esc(r[0]) + '</td>'
        : '<th scope="row">' + esc(r[0]) + '</th><td>' + r.slice(1).filter(Boolean).map(esc).join('<br>') + '</td>') + '</tr>').join('');
      out.push('<div class="spec-wrap"><table class="spec-table">' + head + '<tbody>' + body + '</tbody></table></div>');
      continue;
    }
    para.push(line.trim());
    i++;
  }
  flush();
  return out.join('\n');
}

module.exports = { renderDescription };
