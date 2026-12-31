/* CSV in and out. Reads comma, semicolon and tab files, quoted fields and Excel's byte order mark. */
export function parse(text) {
  const s = String(text).replace(/^\uFEFF/, ''), head = s.split(/\r?\n/, 1)[0];
  const sep = [';', '\t', ','].reduce((a, c) => head.split(c).length > head.split(a).length ? c : a, ',');
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && !cell) q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const full = rows.filter((r) => r.some((x) => x.trim()));
  if (!full.length) return [];
  const keys = full[0].map((k) => k.trim().toLowerCase());
  return full.slice(1).map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}
/** A leading = + - @ would run as a formula in Excel, so text cells get a quote mark in front. Numbers stay numbers. */
export function stringify(cols, rows) {
  const cell = (v) => {
    if (v == null) return '';
    if (typeof v === 'number') return String(v);
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",;\n\r\t]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + [cols.map((c) => cell(c[0])).join(','), ...rows.map((r) => cols.map((c) => cell(c[1](r))).join(','))].join('\r\n');
}
