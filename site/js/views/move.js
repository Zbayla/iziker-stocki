import * as C from '../core.js';
import { html, raw, icon, qty, field, empty, toast, plural } from '../ui.js';
import { app, acts, inputs, changes, findItems, isCode } from '../ctx.js';
import { canScan, scan } from '../scan.js';

const KINDS = [['receive', 'Receive', 'move'], ['use', 'Use', 'move'], ['waste', 'Waste', 'move'], ['transfer', 'Transfer', 'move'], ['return', 'Return', 'adjust'], ['adjust', 'Correct', 'adjust']];
const HELP = { receive: 'Stock that came in without an order. For an ordered delivery, open the order and receive it there.', use: 'Stock taken for cooking, service or work.', waste: 'Stock thrown away or given away.', transfer: 'From one place to another.', return: 'Stock sent back to a supplier.', adjust: 'Write a plus or minus amount. To check a whole shelf, do a stock count instead.' };
const d = { type: 'receive', loc: '', to: '', reason: C.WASTE_REASONS[0], note: '', lines: [], find: '' };
let key = 0;
function add(id, one) {
  const same = d.lines.find((l) => l.item === id && !app.item(id).lots);
  if (same && d.type !== 'adjust') { same.qty = String((C.num(same.qty) || 1) + 1); return same.k; }
  if (!d.lines.length && !d.loc) d.loc = app.item(id).home || '';
  d.lines.push({ k: ++key, item: id, qty: one && d.type !== 'adjust' ? '1' : '', unit: 'u', cost: '', exp: '', lot: '' }); return key;
}
const toUnits = (l) => { const x = C.num(l.qty); return l.unit === 'p' ? C.r4(x * app.item(l.item).pack) : x; };
function line(l) {
  const it = app.item(l.item), s = C.stockOf(app.ov.proj, l.item), here = s.byLoc[d.loc] || 0, id = `l${l.k}`, inp = (k, label, x = '') => html`<div class="fld"><label for="${id}${k}">${label}</label><input id="${id}${k}" data-in="m-l" data-k="${l.k}" data-f="${k}" value="${l[k]}" ${raw(x)}></div>`;
  return html`<li><div class="who"><b>${it.name}</b><small>${qty(here, it)} here${s.total !== here && html`, ${qty(s.total, it)} in total`}</small></div><button type="button" class="icb" data-act="m-del" data-k="${l.k}" aria-label="Remove ${it.name}">${icon('x')}</button>
    <div class="ins">${inp('qty', d.type === 'adjust' ? 'Plus or minus' : 'Quantity', `inputmode="${d.type === 'adjust' ? 'text' : 'decimal'}" autocomplete="off"`)}
      ${it.pack > 0 ? html`<div class="fld"><label for="${id}unit">Counted in</label><select id="${id}unit" data-ch="m-l" data-k="${l.k}" data-f="unit"><option value="u">${it.unit}</option><option value="p" ${raw(l.unit === 'p' ? 'selected' : '')}>${it.packName || 'pack'} of ${it.pack}</option></select></div>` : html`<div class="fld"><label>Counted in</label><span style="padding:9px 0">${it.unit}</span></div>`}
      ${d.type === 'receive' && inp('cost', `Cost per ${it.unit}`, `inputmode="decimal" placeholder="${+it.cost || ''}"`)}${d.type === 'receive' && it.lots && inp('exp', 'Use by', 'type="date"')}</div></li>`;
}
export default {
  title: 'Record',
  render(type, qs) {
    if (!app.can('move')) return empty('move', 'You can look around', 'Your role does not include recording stock. Ask an owner to change it.');
    const kinds = KINDS.filter((k) => app.can(k[2]));
    if (type && kinds.some((k) => k[0] === type) && type !== d.type) { d.type = type; }
    if (qs.get('item') && app.state.items[qs.get('item')]) { d.lines = []; const it = app.item(qs.get('item')); d.loc = it.home || d.loc; add(it.id); history.replaceState(null, '', `#/move/${d.type}`); setTimeout(() => document.getElementById(`l${key}qty`)?.focus()); }
    if (!app.places.length) return empty('move', 'Add a place first', 'Stock always sits somewhere: a bar, a kitchen, a storeroom.', html`<a class="btn main" href="#/setup/places">Add a place</a>`);
    if (!app.state.locations[d.loc] || app.state.locations[d.loc].off) d.loc = app.places[0].id;
    const pl = app.places.map((l) => [l.id, l.name]);
    return html`<nav class="seg" aria-label="Kind of movement">${kinds.map(([k, t]) => html`<a href="#/move/${k}" ${raw(k === d.type ? 'aria-current="page"' : '')}>${icon(k)}${t}</a>`)}</nav>
      <p class="hint" style="margin-bottom:14px">${HELP[d.type]}</p>
      <div class="form" style="max-width:760px">${field({ label: d.type === 'transfer' ? 'From' : 'Place', name: 'loc', value: d.loc, options: pl, attrs: 'data-ch="m-f"' })}
        ${d.type === 'transfer' && field({ label: 'To', name: 'to', value: d.to, options: [['', 'Choose'], ...pl.filter((p) => p[0] !== d.loc)], attrs: 'data-ch="m-f"' })}${d.type === 'waste' && field({ label: 'Reason', name: 'reason', value: d.reason, options: C.WASTE_REASONS.map((r) => [r, r]), attrs: 'data-ch="m-f"' })}
        ${field({ label: d.type === 'adjust' ? 'Why' : 'Note', name: 'note', value: d.note, attrs: 'data-in="m-f" maxlength="200"' })}</div>
      <div style="margin-top:18px;max-width:760px"><div style="display:flex;gap:10px"><label class="find" style="flex:1"><span class="sr">Find an item to add</span>${icon('search')}<input type="search" id="m-find" data-in="m-find" data-find placeholder="Add an item: name, code or scan" autocomplete="off" value="${d.find}"></label>${canScan() && html`<button type="button" class="btn" data-act="m-scan">${icon('scan')}Scan</button>`}</div><div id="m-hits">${hits()}</div></div>
      ${d.lines.length ? html`<ul class="lines">${d.lines.map(line)}</ul>` : html`<p class="mu" style="margin:22px 0">Search or scan the first item.</p>`}
      <div class="act"><b>${plural(d.lines.length, 'item')}</b><span class="sp"></span>${d.lines.length > 0 && html`<button type="button" class="btn quiet" data-act="m-clear">Clear</button>`}<button type="button" class="btn main" data-act="m-save" ${raw(d.lines.length ? '' : 'disabled')}>${icon('check')}Save</button><p class="err" id="m-err" role="alert" hidden></p></div>`;
  },
};
function hits() {
  if (!d.find.trim()) return '';
  const r = findItems(d.find, { limit: 8 });
  return html`<ul class="hits">${r.length ? r.map((x) => html`<li><button type="button" data-act="m-add" data-id="${x.item.id}"><span><b>${x.item.name}</b> <small>${x.item.sku || ''}</small></span><span class="mu">${qty(x.stock.byLoc[d.loc] || 0, x.item)} here</span></button></li>`) : html`<li><p>No item matches “${d.find}”.</p></li>`}</ul>`;
}
/** code: it was scanned, so it counts as one and a hand scanner can go straight on with the next. */
const take = (id, code) => { const k = add(id, code); d.find = ''; app.render(); const el = document.getElementById(code === 'hand' && d.type !== 'adjust' ? 'm-find' : `l${k}qty`); el?.focus(); el?.select(); };
inputs['m-find'] = (el) => { d.find = el.value; document.getElementById('m-hits').innerHTML = String(hits()); };
/** Enter adds the best match; that is also how a hand scanner ends its code. */
export function findEnter() {
  const r = findItems(d.find, { limit: 2 });
  if (!d.find.trim()) return;
  const code = r[0] && isCode(r[0], d.find);
  if (r.length === 1 || code) take(r[0].item.id, code ? 'hand' : ''); else if (r.length) document.querySelector('#m-hits button')?.focus(); else toast(`Nothing matches “${d.find}”.`, { tone: 'bad' });
}
/** Enter in a quantity goes back to the search. A scanner that typed its code into the quantity adds that item instead. */
export function lineEnter(el) {
  const l = d.lines.find((x) => x.k === +el.dataset.k), v = el.value.trim();
  const hit = app.ov.rows.map((r) => r.item).flatMap((it) => [it.barcode, it.sku].map((c) => ({ it, c }))).filter(({ c }) => c && c.length >= 5 && v.toLowerCase().endsWith(c.toLowerCase())).sort((a, b) => b.c.length - a.c.length)[0];
  if (hit) { l.qty = v.slice(0, -hit.c.length) || '1'; take(hit.it.id, 'hand'); } else document.getElementById('m-find')?.focus();
}
inputs['m-l'] = (el) => { d.lines.find((l) => l.k === +el.dataset.k)[el.dataset.f] = el.value; el.removeAttribute('aria-invalid'); };
changes['m-l'] = inputs['m-l'];
inputs['m-f'] = (el) => { d[el.name] = el.value; };
changes['m-f'] = (el) => { d[el.name] = el.value; if (el.name === 'loc') { if (d.to === d.loc) d.to = ''; app.render(); } };
acts['m-add'] = (el) => take(el.dataset.id);
acts['m-del'] = (el) => { d.lines = d.lines.filter((l) => l.k !== +el.dataset.k); app.render(); document.getElementById('m-find')?.focus(); };
acts['m-clear'] = () => { d.lines = []; d.note = ''; app.render(); };
acts['m-scan'] = () => scan((code) => { const r = findItems(code, { limit: 1 })[0]; if (r && isCode(r, code)) take(r.item.id, 'camera'); else toast(`No item has the barcode ${code}.`, { tone: 'bad' }); });
acts['m-save'] = () => {
  const err = document.getElementById('m-err'); err.hidden = true;
  try {
    const lines = d.lines.map((l) => {
      const it = app.item(l.item), x = toUnits(l), bad = (f, t) => { const el = document.getElementById(`l${l.k}${f}`); el?.setAttribute('aria-invalid', 'true'); el?.focus(); throw new Error(t); };
      if (!Number.isFinite(x) || !x) bad('qty', `Enter the quantity of ${it.name}.`);
      const cost = l.cost === '' || d.type !== 'receive' ? undefined : C.num(l.cost); if (cost !== undefined && !(cost >= 0)) bad('cost', `Check the cost of ${it.name}.`);
      if (d.type === 'receive' && it.lots && !l.exp) bad('exp', `Enter the use-by date of ${it.name}.`);
      return { item: l.item, qty: x, cost: d.type === 'receive' ? cost ?? (it.cost || undefined) : undefined, exp: d.type === 'receive' ? l.exp : '' };
    });
    if (d.type === 'adjust' && !d.note.trim()) throw new Error('Write a few words about why, so others understand it later.');
    app.record({ type: d.type, loc: d.loc, to: d.to, lines, note: d.note.trim(), reason: d.type === 'waste' ? d.reason : '' }, `${C.TYPES[d.type].label}: ${plural(lines.length, 'item')} saved.`);
    d.lines = []; d.note = ''; app.render(); document.getElementById('m-find')?.focus();
  } catch (e) { err.textContent = e.message; err.hidden = false; }
};
