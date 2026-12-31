import * as C from '../core.js';
import * as csv from '../csv.js';
import { html, raw, icon, badge, field, dialog, confirm, toast, plural, pickFile, download, money, values } from '../ui.js';
import { app, acts, changes } from '../ctx.js';
import { itemsCsv } from './items.js';
import { movesCsv } from './reports.js';
import { blank, COLLS } from '../store.js';

const ROLES = [['owner', 'Owner', 'Everything, and the team'], ['manager', 'Manager', 'Everything except the team'], ['staff', 'Staff', 'Receive, use, waste, move, count'], ['viewer', 'Viewer', 'Only looks']];
const CUR = ['EUR', 'HUF', 'USD', 'GBP', 'CHF', 'MAD', 'PLN', 'CZK', 'RON', 'SEK', 'NOK', 'DKK'];
const tabs = () => [['business', 'Business'], ['places', 'Places'], ['suppliers', 'Suppliers'], ...(app.cloud ? [['team', 'Team']] : []), ['data', 'Data']];
const card = (rows, cols) => html`<div class="tw"><table class="fit"><thead><tr>${cols.map((c) => html`<th scope="col">${c}</th>`)}</tr></thead><tbody>${rows}</tbody></table></div>`;
const VIEW = {
  business() {
    const s = app.ov.settings, ro = app.can('edit') ? '' : ' disabled'; let theme = 'dark'; try { theme = localStorage.getItem('stocki-theme') || 'dark'; } catch { /* default */ }
    return html`<div class="cols even"><section class="pan"><form data-form="settings" class="form">${field({ label: 'Business name', name: 'name', value: s.name, required: true, wide: true, attrs: `maxlength="80"${ro}` })}${field({ label: 'Currency', name: 'currency', value: s.currency, options: CUR.map((c) => [c, c]), attrs: ro })}${field({ label: 'Warn before expiry', name: 'expiryDays', type: 'num', value: s.expiryDays, suffix: 'days', attrs: ro })}
        <h3>Order suggestions</h3>${field({ label: 'You order every', name: 'review', type: 'num', value: s.review, suffix: 'days', attrs: ro })}${field({ label: 'Learn from the last', name: 'window', type: 'num', value: s.window, suffix: 'days', attrs: ro })}${field({ label: 'Reserve for busy days', name: 'service', value: s.service, options: [[90, 'Small: runs out now and then'], [95, 'Normal'], [97.5, 'Large'], [99, 'Very large: almost never runs out']], wide: true, attrs: ro, hint: 'A larger reserve ties up more money in stock.' })}
        ${field({ label: 'Allow stock below zero', name: 'allowNegative', type: 'check', value: s.allowNegative, wide: true, attrs: ro, hint: 'Lets people record use before the delivery was entered.' })}<p class="err wide" role="alert" hidden></p>${!ro && html`<div class="wide"><button class="btn main">Save</button></div>`}</form></section>
      <section class="pan" style="align-self:start"><h2>This device</h2>${field({ label: 'Colours', name: 'theme', value: theme, options: [['dark', 'Dark'], ['light', 'Light'], ['auto', 'Same as the device']], attrs: 'data-ch="theme"' })}${app.cloud && html`<p style="margin-top:18px">Signed in as <b>${app.me.name}</b><br><span class="mu">${app.me.email}, ${app.me.role}</span></p><p style="margin-top:12px"><button type="button" class="btn" data-act="signout">Sign out</button></p>`}</section></div>`;
  },
  places() {
    const edit = app.can('edit');
    return html`<div class="bar-t"><span class="mu">Rooms, shelves, vans: wherever stock sits.</span><span class="sp"></span>${edit && html`<button type="button" class="btn main" data-act="loc-edit">${icon('plus')}Add place</button>`}</div>
      ${card(Object.values(app.state.locations).sort((a, b) => !!a.off - !!b.off || a.name.localeCompare(b.name)).map((l) => { const rs = app.ov.rows.filter((r) => r.stock.byLoc[l.id]); return html`<tr><td><b>${l.name}</b> ${l.off && badge('mute', 'box', 'Archived')}</td><td>${plural(rs.length, 'item')}</td><td class="o">${money(rs.reduce((x, r) => x + Math.max(0, r.stock.byLoc[l.id]) * r.stock.avg, 0), 0)}</td><td class="r">${edit && html`<button type="button" class="btn sm" data-act="loc-edit" data-id="${l.id}" aria-label="Edit ${l.name}">Edit</button>`}</td></tr>`; }), ['Place', 'Has', html`<span class="o">Value</span>`, html`<span class="sr">Edit</span>`])}`;
  },
  suppliers() {
    const edit = app.can('edit'), list = Object.values(app.state.suppliers).sort((a, b) => a.name.localeCompare(b.name));
    return html`<div class="bar-t"><span class="mu">The delivery time decides how early Stocki tells you to order.</span><span class="sp"></span>${edit && html`<button type="button" class="btn main" data-act="sup-edit">${icon('plus')}Add supplier</button>`}</div>
      ${list.length ? card(list.map((s) => html`<tr><td><b>${s.name}</b><small>${[s.email, s.phone].filter(Boolean).join(', ')}</small></td><td>${plural(s.lead ?? 3, 'day')}</td><td>${s.minOrder ? money(s.minOrder, 0) : 'None'}</td><td>${app.ov.rows.filter((r) => r.item.supplier === s.id).length}</td><td class="r">${edit && html`<button type="button" class="btn sm" data-act="sup-edit" data-id="${s.id}" aria-label="Edit ${s.name}">Edit</button>`}</td></tr>`), ['Supplier', 'Delivers in', 'Minimum', 'Items', html`<span class="sr">Edit</span>`]) : html`<p class="mu">No suppliers yet.</p>`}`;
  },
  team() {
    const own = app.can('team');
    return html`<div class="bar-t"><span class="mu">Add a person’s email here. They open Stocki, choose “Create my account” and use that same address.</span><span class="sp"></span>${own && html`<button type="button" class="btn main" data-act="team-edit">${icon('plus')}Add person</button>`}</div>
      ${card((app.me.members || []).map((m) => html`<tr><td><b>${m.name || m.email}</b><small>${m.email}</small></td><td>${ROLES.find((r) => r[0] === m.role)[1]}<small>${ROLES.find((r) => r[0] === m.role)[2]}</small></td><td class="r">${own && html`<button type="button" class="btn sm" data-act="team-edit" data-id="${m.email}" aria-label="Edit ${m.name || m.email}">Edit</button>`}</td></tr>`), ['Person', 'Role', html`<span class="sr">Edit</span>`])}`;
  },
  data() {
    const edit = app.can('edit');
    return html`<div class="cols even">${edit && html`<section class="pan"><h2>Import items</h2><p style="margin-bottom:12px">Bring in a spreadsheet saved as CSV. Only <b>name</b> is needed. These columns are understood: sku, barcode, category, unit, pack, cost, supplier, min, max, place, in stock, use by.</p><p style="margin-bottom:14px" class="hint">Items with a known code or name are updated. “In stock” counts only for new items.</p><button type="button" class="btn main" data-act="d-import">${icon('file')}Choose a CSV file</button></section>`}
      <section class="pan"><h2>Export</h2><p style="margin-bottom:14px">Your data stays yours. CSV opens in Excel and Google Sheets; the full copy can be loaded back.</p><div style="display:flex;gap:10px;flex-wrap:wrap"><button type="button" class="btn" data-act="d-items">Items (CSV)</button><button type="button" class="btn" data-act="d-moves">Movements (CSV)</button><button type="button" class="btn" data-act="d-backup">Full copy (JSON)</button></div></section>
      ${!app.cloud && html`<section class="pan"><h2>This demo</h2><p style="margin-bottom:14px">Everything here is saved only in this browser. Try anything: you can always start over.</p><div style="display:flex;gap:10px;flex-wrap:wrap"><button type="button" class="btn" data-act="d-empty">Start empty</button><button type="button" class="btn" data-act="d-demo">Load the sample café</button><button type="button" class="btn" data-act="d-restore">Load a full copy</button></div></section>`}</div>`;
  },
};
export default {
  title: 'Settings',
  render(tab) { const t = tabs().some((x) => x[0] === tab) ? tab : 'business'; return html`<nav class="seg" aria-label="Settings">${tabs().map(([k, n]) => html`<a href="#/setup/${k}" ${raw(k === t ? 'aria-current="page"' : '')}>${n}</a>`)}</nav>${VIEW[t]()}`; },
};
export function saveSettings(form) {
  const v = values(form), err = form.querySelector('.err'), n = (k, lo, hi, t) => { const x = C.num(v[k]); if (!(x >= lo && x <= hi)) throw new Error(`${t}: enter ${lo} to ${hi} days.`); return Math.round(x); };
  try {
    if (!v.name) throw new Error('Enter the name of the business.');
    const d = { ...app.state.settings, name: v.name, currency: v.currency, service: +v.service, allowNegative: v.allowNegative, expiryDays: n('expiryDays', 0, 365, 'Warn before expiry'), review: n('review', 1, 60, 'You order every'), window: n('window', 14, 180, 'Learn from the last') };
    err.hidden = true; app.save({ docs: [{ coll: 'settings', id: 'main', data: d }] }); toast('Saved.');
  } catch (e) { err.textContent = e.message; err.hidden = false; }
}
changes.theme = (el) => { try { localStorage.setItem('stocki-theme', el.value); } catch { /* until reload */ } document.documentElement.dataset.theme = el.value === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : el.value; app.render(); };
acts['loc-edit'] = (el) => {
  const l = app.state.locations[el.dataset.id] || {}, held = app.hold('locations', l.id), has = l.id && app.ov.rows.some((r) => r.stock.byLoc[l.id]);
  dialog({ title: l.id ? 'Edit place' : 'Add a place', body: html`<div class="form">${field({ label: 'Name', name: 'name', value: l.name, required: true, wide: true, attrs: 'autofocus maxlength="60"' })}${l.id && field({ label: 'Archived', name: 'off', type: 'check', value: l.off, wide: true, hint: has ? 'Move its stock somewhere else first.' : 'Hides it from lists.' })}</div>`,
    submit(v) { if (v.off && has) throw new Error('There is still stock in this place. Transfer it first.'); app.put('locations', { ...l, id: l.id || C.uid('loc-'), name: v.name, off: !!v.off }, held); } });
};
acts['sup-edit'] = (el) => {
  const s = app.state.suppliers[el.dataset.id] || { lead: 3 }, held = app.hold('suppliers', s.id);
  dialog({ title: s.id ? 'Edit supplier' : 'Add a supplier', body: html`<div class="form">${field({ label: 'Name', name: 'name', value: s.name, required: true, wide: true, attrs: 'autofocus maxlength="80"' })}${field({ label: 'Email for orders', name: 'email', type: 'email', value: s.email })}${field({ label: 'Phone', name: 'phone', type: 'tel', value: s.phone })}${field({ label: 'Delivers in', name: 'lead', type: 'num', value: s.lead, suffix: 'days' })}${field({ label: 'Minimum order', name: 'minOrder', type: 'num', value: s.minOrder || '', suffix: app.ov.settings.currency })}${field({ label: 'Note', name: 'note', type: 'textarea', value: s.note, wide: true, attrs: 'maxlength="500"' })}</div>`,
    submit(v) { const lead = C.num(v.lead), min = v.minOrder === '' ? 0 : C.num(v.minOrder); if (!(lead >= 0 && lead <= 365)) throw new Error('Delivers in: enter 0 to 365 days.'); if (!(min >= 0)) throw new Error('Check the minimum order.'); app.put('suppliers', { ...s, ...v, id: s.id || C.uid('sup-'), lead: Math.round(lead), minOrder: min }, held); } });
};
acts['team-edit'] = (el) => {
  const m = (app.me.members || []).find((x) => x.email === el.dataset.id) || { role: 'staff' }, save = async (...a) => { await app.cloud.setMember(...a); Object.assign(app.me, await app.cloud.me()); app.render(); };
  dialog({ title: m.email ? 'Edit person' : 'Add a person', extra: m.email && html`<button type="button" class="btn quiet" data-del>Remove</button>`, body: html`<div class="form">${field({ label: 'Name', name: 'name', value: m.name, required: true, wide: true, attrs: 'maxlength="80"' })}${field({ label: 'Email', name: 'email', type: 'email', value: m.email, required: true, wide: true, attrs: m.email ? 'readonly' : '' })}${field({ label: 'Role', name: 'role', value: m.role, options: ROLES.map((r) => [r[0], `${r[1]}: ${r[2]}`]), wide: true })}</div>`,
    ready(d) { d.querySelector('[data-del]')?.addEventListener('click', () => { d.close(); confirm(`Remove ${m.name || m.email}?`, 'They lose access at once. What they recorded stays.', 'Remove', () => save(m.email, '', null)); }); }, submit: (v) => save(v.email, v.name, v.role) });
};

/* ---------- import, export ---------- */
const pick = (r, ...k) => { for (const x of k) if (r[x]) return r[x]; return ''; };
function isoDate(s) {
  if (!s) return ''; let m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?$/); if (!m) { const e = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})$/); if (!e) return null; m = [0, e[3], e[2], e[1]]; }
  const k = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`, d = new Date(`${k}T12:00`); return !Number.isNaN(+d) && C.dayKey(d) === k ? k : null;
}
export function readItems(rows, st, places) {
  const docs = [], start = [], bad = [], made = {}, have = Object.values(st.items), sup = Object.values(st.suppliers), locs = [...places]; let fresh = 0;
  const named = (list, coll, prefix, name, extra) => { if (!name) return ''; let x = list.find((y) => y.name.toLowerCase() === name.toLowerCase()); if (!x) { x = { id: C.uid(prefix), name, ...extra }; list.push(x); docs.push({ coll, id: x.id, data: x }); } return x.id; };
  const mark = C.decimalMark(rows.flatMap((r) => ['pack', 'pack size', 'cost', 'price', 'min', 'minimum', 'max', 'maximum', 'in stock', 'stock', 'qty', 'quantity'].map((k) => r[k])));
  rows.forEach((r, i) => {
    const name = pick(r, 'name', 'item', 'product'), at = `Row ${i + 2}`; if (!name) { bad.push(`${at}: no name.`); return; }
    const sku = pick(r, 'sku', 'code'), old = have.find((x) => sku && x.sku === sku) || have.find((x) => x.name.toLowerCase() === name.toLowerCase());
    const n = (...k) => { const v = pick(r, ...k); if (v === '') return null; const x = C.numIn(v, mark); if (!(x >= 0)) { bad.push(C.num(v) >= 0 ? `${at}, ${name}: “${v}” can be read in two ways. Write it without a thousands mark.` : `${at}, ${name}: “${v}” is not a number.`); return null; } return x; };
    const exp = isoDate(pick(r, 'use by', 'expiry', 'exp')); if (exp === null) { bad.push(`${at}, ${name}: write the date as 2027-01-31.`); return; }
    const same = [name.toLowerCase(), sku && `code ${sku}`, old && `id ${old.id}`].filter(Boolean); if (same.some((k) => made[k])) { bad.push(`${at}: ${name} is in the file twice, or shares its code with another row.`); return; } same.forEach((k) => { made[k] = 1; });
    const keep = (v, k, d) => v ?? old?.[k] ?? d, txt = (v, k, d = '') => v || old?.[k] || d;
    const home = named(locs, 'locations', 'loc-', pick(r, 'place', 'location'), {}) || old?.home || locs[0]?.id || '';
    const it = { ...old, id: old?.id || C.uid('it-'), name, sku: sku || old?.sku || '', barcode: txt(pick(r, 'barcode', 'ean'), 'barcode'), cat: txt(pick(r, 'category', 'cat'), 'cat'), unit: old?.unit || pick(r, 'unit') || 'pc', pack: keep(n('pack', 'pack size') || null, 'pack', null), packName: old?.packName || '', cost: keep(n('cost', 'price'), 'cost', null), min: keep(n('min', 'minimum'), 'min', null), max: keep(n('max', 'maximum'), 'max', null), supplier: named(sup, 'suppliers', 'sup-', pick(r, 'supplier'), { lead: 3, email: '', phone: '', minOrder: 0, note: '' }) || old?.supplier || '', home, lots: old?.lots || !!exp, whole: old?.whole ?? !['kg', 'l', 'm', 'g', 'ml'].includes((pick(r, 'unit') || 'pc').toLowerCase()) };
    docs.push({ coll: 'items', id: it.id, data: it }); if (!old) { fresh++; const q = n('in stock', 'stock', 'qty', 'quantity'); if (q) start.push({ loc: home, item: it, qty: q, cost: it.cost, exp: it.lots ? exp : '' }); }
  });
  return { docs, start, bad, fresh, changed: docs.filter((d) => d.coll === 'items').length - fresh };
}
acts['d-import'] = async () => {
  const text = await pickFile('.csv,text/csv'); if (!text) return;
  const rows = csv.parse(text); if (!rows.length) { toast('This file has no rows.', { tone: 'bad' }); return; }
  if (rows.length > 1500) { toast('Import up to 1,500 rows at a time.', { tone: 'bad' }); return; }
  const r = readItems(rows, app.state, app.places), n = r.fresh + r.changed;
  if (r.start.some((s) => !s.loc)) { toast('Add a place first, or a “place” column, so the stock has somewhere to go.', { tone: 'bad' }); return; }
  dialog({ title: 'Check the import', ok: `Import ${plural(n, 'item')}`, submit: n > 0 && (() => {
    const items = { ...app.state.items, ...Object.fromEntries(r.start.map((s) => [s.item.id, s.item])) }, ref = C.uid('imp'), by = {}; r.start.forEach((s) => (by[s.loc] ||= []).push({ item: s.item.id, qty: s.qty, cost: s.cost, exp: s.exp }));
    const moves = Object.entries(by).flatMap(([loc, lines], i) => C.record({ type: 'opening', loc, lines, note: 'Opening stock', by: app.by, ref }, { ...app.ctx(), items }).map((m) => ({ ...m, id: `${m.id}-${i}` })));
    app.save({ docs: r.docs, moves }); toast(`${plural(n, 'item')} imported.`);
  }), body: html`<p><b>${r.fresh}</b> new, <b>${r.changed}</b> updated${r.start.length > 0 && html`, <b>${r.start.length}</b> with stock`}.</p>${r.bad.length > 0 && html`<h3 style="margin-top:14px">Not understood</h3><ul>${r.bad.slice(0, 12).map((b) => html`<li>${b}</li>`)}</ul>${r.bad.length > 12 && html`<p class="hint">and ${r.bad.length - 12} more</p>`}`}` });
};
const today = () => C.dayKey(Date.now());
acts['d-items'] = () => download(`stocki-items-${today()}.csv`, itemsCsv());
acts['d-moves'] = () => download(`stocki-movements-${today()}.csv`, movesCsv(app.state.moves));
acts['d-backup'] = () => download(`stocki-copy-${today()}.json`, JSON.stringify({ stocki: 1, saved: new Date().toISOString(), ...app.state }), 'application/json');
acts['d-empty'] = () => confirm('Start empty?', 'The sample data and everything you changed in this browser are removed.', 'Start empty', async () => { const s = blank(); s.settings = { ...C.DEFAULTS }; s.locations['loc-main'] = { id: 'loc-main', name: 'Storeroom' }; await app.store.replace(s); location.hash = '#/today'; });
acts['d-demo'] = () => confirm('Load the sample café?', 'This replaces everything in this browser.', 'Load sample', async () => { await app.store.replace((await import('../demo.js')).demo()); location.hash = '#/today'; });
acts['d-restore'] = async () => {
  const text = await pickFile('.json,application/json'); if (!text) return;
  let d; try { d = JSON.parse(text); } catch { d = null; }
  if (d?.stocki !== 1 || !Array.isArray(d.moves) || COLLS.some((c) => !d[c] || typeof d[c] !== 'object')) { toast('This is not a Stocki copy.', { tone: 'bad' }); return; }
  confirm('Load this copy?', `It has ${plural(Object.keys(d.items).length, 'item')} and ${plural(d.moves.length, 'movement')}, and replaces everything in this browser.`, 'Load copy', () => app.store.replace(Object.fromEntries([...COLLS, 'moves'].map((k) => [k, d[k]]))));
};
