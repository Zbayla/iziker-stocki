import * as C from '../core.js';
import * as csv from '../csv.js';
import * as bar from '../code128.js';
import { html, raw, icon, status, shelf, qty, q, money, cost, date, shortDate, inDays, field, dialog, confirm, empty, toast, download, printPage, plural, badge } from '../ui.js';
import { app, acts, inputs, changes, go, findItems } from '../ctx.js';
import { chart } from '../charts.js';
import { groups, logRow } from './reports.js';

const f = { t: '', c: '', p: '', s: '', sort: 'name', dir: 1 };
const FILTERS = [['', 'All'], ['need', 'To order'], ['out', 'Out'], ['excess', 'Too much'], ['off', 'Archived']];
const have = (r) => f.p ? r.stock.byLoc[f.p] || 0 : r.stock.total;
const SORT = { name: (r) => r.item.name.toLowerCase(), have, cover: (r) => r.plan.cover ?? Infinity, value: (r) => have(r) * r.stock.avg, cat: (r) => (r.item.cat || '').toLowerCase() };
function list() {
  let rows = f.s === 'off' ? Object.values(app.state.items).filter((i) => i.off && i.name.toLowerCase().includes(f.t.toLowerCase())).map((item) => { const stock = C.stockOf(app.ov.proj, item.id); return { item, stock, plan: C.plan(item, { stock }) }; }) : f.t ? findItems(f.t, { limit: 9999 }) : [...app.ov.rows];
  if (f.c) rows = rows.filter((r) => r.item.cat === f.c);
  if (f.p) rows = rows.filter((r) => r.stock.byLoc[f.p] || r.item.home === f.p);
  if (f.s === 'need') rows = rows.filter((r) => r.plan.order > 0 || ['out', 'low', 'negative'].includes(r.plan.status));
  if (f.s === 'out') rows = rows.filter((r) => ['out', 'negative'].includes(r.plan.status));
  if (f.s === 'excess') rows = rows.filter((r) => r.plan.status === 'excess');
  const k = SORT[f.sort];
  return rows.sort((a, b) => { const x = k(a), y = k(b); return (x < y ? -1 : x > y ? 1 : 0) * f.dir; });
}
const th = (k, t, cls = '') => html`<th scope="col" class="${cls}" ${raw(f.sort === k ? `aria-sort="${f.dir > 0 ? 'ascending' : 'descending'}"` : '')}><button type="button" data-act="i-sort" data-k="${k}">${t}${f.sort === k && icon(f.dir > 0 ? 'up' : 'down')}</button></th>`;
const cover = (p) => p.cover == null ? '–' : p.cover > 365 ? 'over a year' : p.cover < 1 ? 'under a day' : plural(Math.floor(p.cover), 'day');
function table() {
  const rows = list();
  if (!rows.length) return empty('search', 'No items here', f.t ? `Nothing matches “${f.t}”.` : 'No item fits these filters.', html`<button type="button" class="btn" data-act="i-clear">Clear filters</button>`);
  return html`<div class="tw"><table class="fit"><caption class="sr">${plural(rows.length, 'item')}</caption><thead><tr>${th('name', 'Item')}${th('cat', 'Category', 'o')}${th('have', 'In stock')}${th('cover', 'Lasts', 'o')}${th('value', 'Value', 'r o')}<th scope="col">Status</th></tr></thead>
    <tbody>${rows.map((r) => html`<tr data-href="#/item/${r.item.id}"><td><a class="nm" href="#/item/${r.item.id}">${r.item.name}</a><small>${r.item.sku || ''}</small></td><td class="o">${r.item.cat || '–'}</td>
      <td class="lv"><span><b>${qty(have(r), r.item)}</b>${r.plan.point > 0 && html` <em class="o">order at ${q(r.plan.point)}</em>`}</span>${shelf(r.plan, r.stock.total)}</td><td class="o">${cover(r.plan)}</td><td class="r o">${money(have(r) * r.stock.avg)}</td><td>${status(r.plan.status)}</td></tr>`)}</tbody></table></div>`;
}
const redraw = () => { document.getElementById('i-list').innerHTML = String(table()); };
export const items = {
  title: 'Items',
  render(_, qs) {
    if (qs.has('s')) f.s = qs.get('s'); if (qs.has('p')) f.p = qs.get('p');
    const edit = app.can('edit');
    if (!Object.keys(app.state.items).length) return empty('items', 'No items yet', 'An item is anything you buy, keep and use: a kilo of beans, a bottle of gin, a box of screws.', edit && html`<button type="button" class="btn main" data-act="item-new">${icon('plus')}Add an item</button><a class="btn" href="#/setup/data">Import a spreadsheet</a>`);
    return html`<div class="bar-t"><label class="find"><span class="sr">Search items</span>${icon('search')}<input type="search" id="i-find" data-in="i-find" data-find placeholder="Name, code or barcode" value="${f.t}" autocomplete="off"></label>
      <label><span class="sr">Category</span><select data-ch="i-f" data-k="c"><option value="">All categories</option>${app.cats.map((c) => html`<option ${raw(f.c === c ? 'selected' : '')}>${c}</option>`)}</select></label>
      <label><span class="sr">Place</span><select data-ch="i-f" data-k="p"><option value="">All places</option>${app.places.map((l) => html`<option value="${l.id}" ${raw(f.p === l.id ? 'selected' : '')}>${l.name}</option>`)}</select></label>
      <span class="sp"></span><button type="button" class="btn" data-act="i-labels">${icon('print')}Labels</button><button type="button" class="btn" data-act="i-csv">${icon('file')}Export</button>${edit && html`<button type="button" class="btn main" data-act="item-new">${icon('plus')}Add item</button>`}</div>
      <div class="seg" role="group" aria-label="Filter">${FILTERS.map(([k, t]) => html`<button type="button" data-act="i-s" data-k="${k}" aria-pressed="${f.s === k ? 'true' : 'false'}">${t}</button>`)}</div><div id="i-list">${table()}</div>`;
  },
};
inputs['i-find'] = (el) => { f.t = el.value; redraw(); };
changes['i-f'] = (el) => { f[el.dataset.k] = el.value; history.replaceState(null, '', '#/items'); redraw(); };
acts['i-s'] = (el) => { f.s = el.dataset.k; history.replaceState(null, '', '#/items'); app.render(); };
acts['i-sort'] = (el) => { const k = el.dataset.k; f.dir = f.sort === k ? -f.dir : 1; f.sort = k; redraw(); document.querySelector(`[data-act=i-sort][data-k=${k}]`)?.focus(); };
acts['i-clear'] = () => { Object.assign(f, { t: '', c: '', p: '', s: '' }); history.replaceState(null, '', '#/items'); app.render(); };
export const itemsCsv = (rows = app.ov.rows) => csv.stringify([['name', (r) => r.item.name], ['sku', (r) => r.item.sku], ['barcode', (r) => r.item.barcode], ['category', (r) => r.item.cat], ['unit', (r) => r.item.unit], ['pack', (r) => r.item.pack || ''], ['cost', (r) => C.r4(r.stock.avg || r.item.cost || 0) || ''],
  ['supplier', (r) => app.state.suppliers[r.item.supplier]?.name], ['min', (r) => r.item.min ?? ''], ['max', (r) => r.item.max ?? ''], ['in stock', (r) => r.stock.total], ['value', (r) => Math.round(r.stock.value * 100) / 100], ['reorder at', (r) => r.plan.point], ['to order', (r) => r.plan.order]], rows);
acts['i-csv'] = () => download(`stocki-items-${C.dayKey(Date.now())}.csv`, itemsCsv(list()));
export function labels(rows) {
  printPage(html`<div class="labels">${rows.map(({ item: i }) => { const code = [i.barcode, i.sku].find((c) => c && bar.encodable(c)); return html`<div class="lab"><b>${i.name}</b>${code && html`${raw(bar.svg(code))}<div>${code}</div>`}<div>${[app.state.locations[i.home]?.name, i.pack ? `${i.pack} per ${i.packName || 'pack'}` : ''].filter(Boolean).join(', ')}</div></div>`; })}</div>`);
}
acts['i-labels'] = () => { const r = list(); if (r.length) labels(r); };
acts['item-label'] = (el) => labels([{ item: app.item(el.dataset.id) }]);

/* ---------- one item ---------- */
export const item = {
  title: (id) => app.state.items[id]?.name || 'Item',
  render(id) {
    const it = app.state.items[id];
    if (!it) return empty('items', 'This item is gone', 'It may have been removed on another device.', html`<a class="btn" href="#/items">All items</a>`);
    const { ov, state } = app, r = ov.rows.find((x) => x.item.id === id) || { stock: C.stockOf(ov.proj, id), plan: C.plan(it, { stock: C.stockOf(ov.proj, id) }) };
    const { stock: s, plan: p } = r, sup = state.suppliers[it.supplier], hist = C.history(state.moves, id, 60);
    const lots = [...s.lots.values()].filter((l) => l.exp || l.lot).sort((a, b) => (a.exp || '9').localeCompare(b.exp || '9')), today = C.dayKey(Date.now());
    const mine = state.moves.filter((m) => m.item === id), used = Object.values(state.recipes).filter((x) => x.lines.some((l) => l.item === id));
    const act = [['receive', 'Receive', 'move'], ['use', 'Use', 'move'], ['waste', 'Waste', 'move'], ['transfer', 'Transfer', 'move'], ['adjust', 'Correct', 'adjust']].filter((a) => app.can(a[2]));
    const why = p.mean > 0
      ? html`About <b>${qty(p.mean, it)}</b> goes out a day. A delivery takes ${plural(p.lead, 'day')}${sup && html` from ${sup.name}`}. ${p.auto ? html`So order when <b>${qty(p.point, it)}</b> is left, which includes ${qty(p.safety, it)} in reserve for busy days.` : html`You set the reorder point to <b>${qty(p.point, it)}</b> yourself; from use alone it would be ${qty(C.plan({ ...it, min: null }, { stock: s, dem: ov.dem.get(id), supplier: sup, settings: ov.settings }).point, it)}.`}`
      : it.min != null ? html`Order when <b>${qty(it.min, it)}</b> is left. You set this yourself.` : 'Nothing was used lately, so there is no reorder point yet. It appears by itself after some use, or set a minimum.';
    return html`<div class="head"><a class="icb bk" href="#/items" aria-label="All items">${icon('back')}</a>${status(p.status)}${it.off && badge('mute', 'box', 'Archived')}<span class="mu">${[it.sku, it.cat].filter(Boolean).join(', ')}</span><span class="sp"></span>
        <button type="button" class="btn sm" data-act="item-label" data-id="${id}">${icon('print')}Label</button>${app.can('edit') && html`<button type="button" class="btn sm" data-act="item-edit" data-id="${id}">${icon('adjust')}Edit</button>`}</div>
      ${!it.off && act.length > 0 && html`<nav class="quick" aria-label="Record">${act.map(([k, t]) => html`<a href="#/move/${k}?item=${id}">${icon(k)}${t}</a>`)}</nav>`}
      <div class="cols"><div class="stack"><section class="pan"><dl class="facts"><div><dt>In stock</dt><dd>${qty(s.total, it)}${it.pack > 0 && s.total > 0 && html`<small>${q(s.total / it.pack)} × ${it.packName || 'pack'}</small>`}</dd></div><div><dt>Lasts</dt><dd>${cover(p)}</dd></div><div><dt>On its way</dt><dd>${qty(p.incoming, it)}</dd></div><div><dt>Average cost</dt><dd>${cost(s.avg || it.cost || 0)}<small>per ${it.unit}</small></dd></div><div><dt>Value</dt><dd>${money(s.value)}</dd></div></dl>
          <div style="margin:16px 0 14px">${shelf(p, s.total)}</div><p>${why}</p>${p.order > 0 && html`<p style="margin-top:8px"><b>Suggested order: ${qty(p.order, it)}</b>${it.pack > 0 && html` (${q(p.order / it.pack)} × ${it.packName || 'pack'})`}</p>`}</section>
        <section class="pan"><h2>Last 60 days</h2>${chart({ kind: 'line', title: `Stock of ${it.name}`, summary: `Now ${qty(s.total, it)}.`, head: ['Day', it.unit], data: hist.map((h) => ({ label: date(h.t), short: shortDate(h.t), value: h.qty })), fmt: (v) => qty(v, it), axis: q, ref: p.point > 0 ? { value: p.point, label: `Order at ${q(p.point)}` } : null })}</section>
        <section class="pan"><h2>Movements</h2>${mine.length ? html`<ul class="log">${groups(mine, 12).map((g) => logRow(g, true))}</ul><p style="margin-top:12px"><a href="#/activity?item=${id}">All movements</a></p>` : html`<p class="mu">Nothing recorded yet.</p>`}</section></div>
      <div class="stack"><section class="pan"><h2>Where it is</h2><div class="tw"><table class="mini"><tbody>${app.places.filter((l) => s.byLoc[l.id] || it.home === l.id).map((l) => html`<tr><td>${l.name}${it.home === l.id && html`<small>Usual place</small>`}</td><td class="r"><b>${qty(s.byLoc[l.id] || 0, it)}</b></td></tr>`)}</tbody></table></div></section>
        ${lots.length > 0 && html`<section class="pan"><h2>Batches</h2><div class="tw"><table class="mini"><thead><tr><th scope="col">Use by</th><th scope="col">Place</th><th scope="col" class="r">Left</th></tr></thead><tbody>${lots.map((l) => { const n = l.exp ? C.daysBetween(today, l.exp) : null; return html`<tr><td>${l.exp ? html`${date(l.exp)}<small>${n < 0 ? badge('bad', 'warn', `Past, ${inDays(n)}`) : n <= ov.settings.expiryDays ? badge('low', 'clock', inDays(n)) : inDays(n)}</small>` : '–'}${l.lot && html`<small>Batch ${l.lot}</small>`}</td><td>${app.place(l.loc)}</td><td class="r">${qty(l.qty, it)}</td></tr>`; })}</tbody></table></div></section>`}
        <section class="pan"><h2>Details</h2><dl class="facts"><div><dt>Supplier</dt><dd style="font-size:15px">${sup?.name || 'None'}</dd></div><div><dt>Barcode</dt><dd style="font-size:15px">${it.barcode || 'None'}</dd></div>${used.length > 0 && html`<div style="grid-column:1/-1"><dt>In recipes</dt><dd style="font-size:15px">${used.map((x) => x.name).join(', ')}</dd></div>`}${it.note && html`<div style="grid-column:1/-1"><dt>Note</dt><dd style="font-size:15px">${it.note}</dd></div>`}</dl></section></div></div>`;
  },
};

const n = (v, name, { min = 0, whole } = {}) => {
  if (v === '') return null; const x = C.num(v);
  if (!Number.isFinite(x) || x < min) throw new Error(`${name}: enter a number${min >= 0 ? ' of zero or more' : ''}.`);
  return whole ? Math.round(x) : x;
};
export function itemForm(it) {
  const isNew = !it, st = app.state, held = app.hold('items', it?.id); it ||= { unit: 'pc', home: app.places[0]?.id, whole: true };
  const units = ['pc', 'kg', 'g', 'l', 'ml', 'bottle', 'can', 'box', 'pack', 'bag', 'm', 'pair'], hasStock = !isNew && C.stockOf(app.ov.proj, it.id).total !== 0;
  dialog({
    title: isNew ? 'Add an item' : 'Edit item', wide: true, ok: isNew ? 'Add item' : 'Save',
    extra: !isNew && html`<button type="button" class="btn quiet" data-act="item-off" data-id="${it.id}">${it.off ? 'Bring back' : 'Archive'}</button>`,
    body: html`<div class="form">${field({ label: 'Name', name: 'name', value: it.name, required: true, wide: true, attrs: 'autofocus maxlength="120"' })}
      ${field({ label: 'Category', name: 'cat', value: it.cat, attrs: 'list="cats" maxlength="60"' })}<datalist id="cats">${app.cats.map((c) => html`<option value="${c}">`)}</datalist>
      ${field({ label: 'Counted in', name: 'unit', value: it.unit, required: true, attrs: `list="units" maxlength="12"${hasStock ? ' readonly' : ''}`, hint: hasStock ? 'Fixed while there is stock.' : 'The unit you use, not the one you buy.' })}<datalist id="units">${units.map((u) => html`<option value="${u}">`)}</datalist>
      ${field({ label: 'Code (SKU)', name: 'sku', value: it.sku, attrs: 'maxlength="40"' })}${field({ label: 'Barcode', name: 'barcode', value: it.barcode, attrs: 'maxlength="60"', hint: 'Click here and scan with a hand scanner.' })}
      ${field({ label: 'Usual place', name: 'home', value: it.home, options: [['', 'None'], ...app.places.map((l) => [l.id, l.name])] })}${field({ label: 'Supplier', name: 'supplier', value: it.supplier, options: [['', 'None'], ...Object.values(st.suppliers).map((x) => [x.id, x.name])] })}
      <h3>Buying</h3>${field({ label: 'Bought in packs of', name: 'pack', type: 'num', value: it.pack ?? '', hint: 'Leave empty if you buy single units.' })}${field({ label: 'Pack is called', name: 'packName', value: it.packName, attrs: 'placeholder="case, box, crate" maxlength="20"' })}
      ${field({ label: 'Cost per unit', name: 'cost', type: 'num', value: it.cost || '', suffix: app.ov.settings.currency, hint: 'Without VAT.' })}${field({ label: 'Delivery takes', name: 'lead', type: 'num', value: it.lead ?? '', suffix: 'days', hint: 'Empty: the supplier’s usual time.' })}
      <h3>When to order</h3>${field({ label: 'Minimum', name: 'min', type: 'num', value: it.min ?? '', hint: 'Empty: Stocki works it out from use.' })}${field({ label: 'Maximum', name: 'max', type: 'num', value: it.max ?? '', hint: 'Orders fill up to here.' })}
      ${field({ label: 'Track expiry dates and batches', name: 'lots', type: 'check', value: it.lots, hint: 'Asks for a date with every delivery and uses the oldest first.', wide: true })}${field({ label: 'Order whole units only', name: 'whole', type: 'check', value: it.whole !== false, wide: true })}
      ${isNew && html`<h3>What you have now</h3>${field({ label: 'In stock', name: 'have', type: 'num', hint: 'Goes to the usual place.' })}${field({ label: 'Use by', name: 'exp', type: 'date' })}`}${field({ label: 'Note', name: 'note', type: 'textarea', value: it.note, wide: true, attrs: 'maxlength="500"' })}</div>`,
    submit(v) {
      const d = { ...it, id: it.id || C.uid('it-'), name: v.name, cat: v.cat, unit: v.unit, sku: v.sku, barcode: v.barcode, home: v.home, supplier: v.supplier, packName: v.packName, lots: v.lots, whole: v.whole, note: v.note,
        pack: n(v.pack, 'Pack size'), cost: n(v.cost, 'Cost'), lead: n(v.lead, 'Delivery time', { whole: true }), min: n(v.min, 'Minimum'), max: n(v.max, 'Maximum') };
      for (const [k, t] of [['sku', 'code'], ['barcode', 'barcode']]) { const o = d[k] && Object.values(st.items).find((x) => x.id !== d.id && x[k] === d[k]); if (o) throw new Error(`${o.name} already has this ${t}.`); }
      if (d.min != null && d.max != null && d.max < d.min) throw new Error('The maximum must be above the minimum.');
      const start = isNew ? n(v.have, 'In stock') : null; let moves = [];
      if (start) {
        if (!d.home) throw new Error('Choose a usual place for the stock you have.');
        if (d.lots && !v.exp) throw new Error('Enter the use-by date of the stock you have.');
        moves = C.record({ type: 'opening', loc: d.home, by: app.by, note: 'Opening stock', lines: [{ item: d.id, qty: start, cost: d.cost, exp: d.lots ? v.exp : '' }] }, { ...app.ctx(), items: { ...st.items, [d.id]: d } });
      }
      app.save({ docs: [{ coll: 'items', id: d.id, ...held, data: d }], moves });
      toast(isNew ? `${d.name} added.` : 'Saved.');
    },
  });
}
acts['item-new'] = () => itemForm();
acts['item-edit'] = (el) => itemForm(app.state.items[el.dataset.id]);
acts['item-off'] = (el) => {
  const it = app.item(el.dataset.id), left = C.stockOf(app.ov.proj, it.id).total, held = app.hold('items', it.id); el.closest('dialog').close();
  if (it.off) { app.put('items', { ...it, off: false }); toast(`${it.name} is back.`); return; }
  confirm(`Archive ${it.name}?`, `${left ? `There is still ${qty(left, it)} in stock. ` : ''}It disappears from lists and orders. Its history stays, and you can bring it back.`, 'Archive', () => { app.put('items', { ...it, off: true }, held); go('#/items'); });
};
