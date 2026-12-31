/* Building blocks for the screens. html`` escapes everything that is put into it, so names typed by people can never run as code. */
import { dayKey, daysBetween, r4 } from './core.js';

class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const out = (v) => v == null || v === false || v === true ? '' : v instanceof Safe ? v.s : Array.isArray(v) ? v.map(out).join('') : esc(v);
export const html = (s, ...v) => new Safe(s.reduce((a, x, i) => a + out(v[i - 1]) + x));
export const raw = (s) => new Safe(s);

const P = {
  today: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>', items: '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  move: '<path d="M7 4v14M7 4L3.5 7.5M7 4l3.5 3.5M17 20V6M17 20l-3.5-3.5M17 20l3.5-3.5"/>', orders: '<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7z"/><circle cx="7.5" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  counts: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M8.5 12l2.3 2.3L15.5 10"/>', recipes: '<path d="M6 3h11a1 1 0 0 1 1 1v17H7a2 2 0 0 1-2-2V4a1 1 0 0 1 1-1zM5 19a2 2 0 0 1 2-2h11M9 8h5"/>',
  reports: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>', activity: '<path d="M12 7v5l3.5 2"/><circle cx="12" cy="12" r="8.5"/>', setup: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  more: '<path d="M4 7h16M4 12h16M4 17h16"/>', plus: '<path d="M12 5v14M5 12h14"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>', scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 9v6M12 9v6M16 9v6"/>',
  receive: '<path d="M12 4v11M12 15l-4-4M12 15l4-4M5 20h14"/>', use: '<path d="M12 15V4M12 4L8 8M12 4l4 4M5 20h14"/>', waste: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5"/>', transfer: '<path d="M4 8h15M19 8l-3.5-3.5M20 16H5M5 16l3.5 3.5"/>', adjust: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>', sale: '<path d="M4 4h2l2 11h10l2-8H7"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
  return: '<path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 5 5v1"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', back: '<path d="M14 6l-6 6 6 6"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', warn: '<path d="M12 4l9 16H3zM12 10v4M12 17v.1"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>', up: '<path d="M12 19V5M12 5l-6 6M12 5l6 6"/>', down: '<path d="M12 5v14M12 19l-6-6M12 19l6-6"/>',
  print: '<path d="M7 8V4h10v4M7 17H4V9h16v8h-3"/><rect x="7" y="14" width="10" height="6"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>', file: '<path d="M6 3h8l5 5v13H6zM14 3v5h5"/>', box: '<path d="M4 8h16v12H4zM3 4h18v4H3zM10 12h4"/>',
};
export const icon = (n) => raw(`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${P[n] || P.items}</svg>`);

/* ---------- numbers and dates ---------- */
let cur = 'EUR';
export const setCurrency = (c) => { cur = c || 'EUR'; };
const nf = (o) => new Intl.NumberFormat('en-GB', o), memo = {};
const fmt = (k, o) => (memo[k] ||= nf(o));
export function money(n, digits) {
  const big = digits ?? (cur === 'HUF' ? 0 : 2);
  try { return fmt(`m${cur}${big}`, { style: 'currency', currency: cur, minimumFractionDigits: big, maximumFractionDigits: big }).format(n || 0); } catch { return `${(n || 0).toFixed(big)} ${cur}`; }
}
export const cost = (n) => money(n, n && Math.abs(n) < 1 ? 3 : undefined);
export const n0 = (n) => fmt('n0', { maximumFractionDigits: 0 }).format(n || 0);
export const q = (n) => fmt('q', { maximumFractionDigits: 2 }).format(Object.is(r4(n), -0) ? 0 : r4(n));
const MANY = { bottle: 'bottles', can: 'cans', box: 'boxes', pack: 'packs', bag: 'bags', pair: 'pairs', case: 'cases', crate: 'crates' };
export const unitFor = (n, u = '') => Math.abs(n) === 1 ? u : MANY[u] || u;
export const qty = (n, item) => `${q(n)} ${unitFor(r4(n), item?.unit)}`.trim();
export const signed = (n, item) => (n > 0 ? '+' : n < 0 ? '−' : '') + qty(Math.abs(n), item);
export const pct = (n) => n == null ? '–' : `${Math.round(n * 100)}%`;
const df = (k, o) => (memo[k] ||= new Intl.DateTimeFormat('en-GB', o));
export const date = (t) => df('d', { day: 'numeric', month: 'short', year: 'numeric' }).format(typeof t === 'string' ? new Date(`${t}T12:00`) : t);
export const shortDate = (t) => df('s', { day: 'numeric', month: 'short' }).format(typeof t === 'string' ? new Date(`${t}T12:00`) : t);
export const time = (t) => df('t', { hour: '2-digit', minute: '2-digit' }).format(t);
export function day(t) {
  const n = daysBetween(dayKey(Date.now()), typeof t === 'string' ? t : dayKey(t));
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : df('w', { weekday: 'short', day: 'numeric', month: 'short' }).format(typeof t === 'string' ? new Date(`${t}T12:00`) : t);
}
export const inDays = (n) => n < -1 ? `${-n} days ago` : n === -1 ? 'yesterday' : n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
export const plural = (n, one, many = one + 's') => `${n0(n)} ${n === 1 ? one : many}`;

/* ---------- pieces ---------- */
const STATUS = { negative: ['bad', 'warn', 'Below zero'], out: ['bad', 'x', 'Out'], low: ['low', 'down', 'Low'], ok: ['ok', 'check', 'Good'], excess: ['mute', 'up', 'Too much'] };
export const badge = (tone, ic, text) => html`<span class="bdg ${tone}">${icon(ic)}${text}</span>`;
export const status = (s) => badge(...STATUS[s]);
/** The shelf: how full, and a mark where it is time to order. */
export function shelf(p, have) {
  const top = Math.max(p.target, have, p.point, 1e-9), at = (v) => Math.max(0, Math.min(100, v / top * 100)).toFixed(1);
  const tone = p.status === 'ok' ? 'ok' : p.status === 'excess' ? 'mute' : p.status === 'low' ? 'low' : 'bad';
  return html`<span class="shelf ${tone}" aria-hidden="true"><i style="width:${at(have)}%"></i>${p.point > 0 && html`<b style="left:${at(p.point)}%"></b>`}</span>`;
}
export const empty = (ic, title, text, action = '') => html`<div class="empty">${icon(ic)}<h2>${title}</h2><p>${text}</p>${action}</div>`;
let fid = 0, page = null;
/** Fields drawn inside fn get the same id every time, so a redraw can find them again. */
export function onPage(fn) { page = {}; try { return fn(); } finally { page = null; } }
export function field({ label, name, value = '', type = 'text', hint = '', required, options, attrs = '', wide, suffix }) {
  const id = page ? `p-${name}${page[name] = (page[name] || 0) + 1}` : `f${++fid}`, d = hint ? raw(` aria-describedby="${id}h"`) : '';
  const v = value ?? '';
  const input = options
    ? html`<select id="${id}" name="${name}"${d} ${raw(attrs)}>${options.map(([k, t]) => html`<option value="${k}" ${raw(String(k) === String(v) ? 'selected' : '')}>${t}</option>`)}</select>`
    : type === 'textarea' ? html`<textarea id="${id}" name="${name}" rows="3"${d} ${raw(attrs)}>${v}</textarea>`
      : type === 'check' ? null
        : html`<input id="${id}" name="${name}" type="${type === 'num' ? 'text' : type}" ${raw(type === 'num' ? 'inputmode="decimal" autocomplete="off"' : '')} value="${v}" ${raw(required ? 'required' : '')}${d} ${raw(attrs)}>`;
  if (type === 'check') return html`<label class="chk${wide ? ' wide' : ''}"><input type="checkbox" name="${name}" ${raw(v ? 'checked' : '')} ${raw(attrs)}><span>${label}${hint && html`<small>${hint}</small>`}</span></label>`;
  return html`<div class="fld${wide ? ' wide' : ''}"><label for="${id}">${label}${required || !hint ? '' : ''}</label>${suffix ? html`<span class="sfx">${input}<em>${suffix}</em></span>` : input}${hint && html`<small id="${id}h">${hint}</small>`}</div>`;
}

/* ---------- dialogs and messages ---------- */
/** Opens a form in a native dialog. submit(form values, form) may throw: the message is shown and the dialog stays open. */
export function dialog({ title, body, submit, ok = 'Save', cancel = 'Cancel', danger, wide, extra = '', ready }) {
  const d = document.createElement('dialog'); d.className = wide ? 'dlg wide' : 'dlg';
  d.setAttribute('aria-labelledby', 'dlgt');
  d.innerHTML = String(html`<form novalidate><header><h2 id="dlgt">${title}</h2><button type="button" class="icb" data-close aria-label="Close">${icon('x')}</button></header>
    <div class="dbody">${body}</div><p class="err" role="alert" hidden></p>
    <footer>${extra}<span class="sp"></span><button type="button" class="btn quiet" data-close>${submit ? cancel : 'Close'}</button>${submit && html`<button class="btn ${danger ? 'danger' : 'main'}">${ok}</button>`}</footer></form>`);
  const back = document.activeElement, form = d.querySelector('form'), err = d.querySelector('.err');
  document.body.append(d);
  d.addEventListener('close', () => { d.remove(); if (back?.isConnected) back.focus(); else document.getElementById(back?.id)?.focus(); });
  d.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) d.close(); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); err.hidden = true;
    const bad = form.querySelector(':invalid');
    if (bad) { fail(`${bad.labels?.[0]?.textContent || 'A field'}: ${bad.validationMessage}`); bad.focus(); return; }
    const b = form.querySelector('footer .btn:last-child'); b.disabled = true;
    try { if (await submit(values(form), form) !== false) d.close(); } catch (x) { fail(x.message); } finally { b.disabled = false; }
  });
  const fail = (t) => { err.textContent = t; err.hidden = false; err.scrollIntoView({ block: 'nearest' }); };
  d.showModal(); ready?.(d, form);
  return d;
}
export const values = (form) => Object.fromEntries([...form.elements].filter((e) => e.name).map((e) => [e.name, e.type === 'checkbox' ? e.checked : e.value.trim()]));
export const confirm = (title, text, ok, fn, danger = true) => dialog({ title, body: html`<p>${text}</p>`, ok, danger, submit: fn });
export function toast(text, { tone = '', action, run, keep = 6000 } = {}) {
  const box = document.getElementById('toasts'), t = document.createElement('div'); t.className = `toast ${tone}`;
  t.innerHTML = String(html`<span>${text}</span>${action && html`<button type="button">${action}</button>`}`);
  t.querySelector('button')?.addEventListener('click', () => { t.remove(); run(); });
  while (box.children.length > 2) box.firstChild.remove();
  box.append(t); setTimeout(() => t.remove(), tone === 'bad' ? 12000 : keep);
}
export function download(name, text, type = 'text/csv') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function pickFile(accept) {
  return new Promise((ok) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = async () => ok(i.files[0] ? await i.files[0].text() : null); i.click(); });
}
export function printPage(content) {
  const p = document.getElementById('print'); p.innerHTML = String(content);
  addEventListener('afterprint', () => { p.innerHTML = ''; }, { once: true }); window.print();
}
