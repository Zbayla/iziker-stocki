import * as C from '../core.js';
import * as csv from '../csv.js';
import { html, raw, icon, badge, qty, signed, money, date, day, time, inDays, plural, download, empty, confirm } from '../ui.js';
import { app, acts, changes } from '../ctx.js';
import { ranked } from '../charts.js';
import { weeklyChart } from './today.js';

/* ---------- movements, grouped by what was saved together ---------- */
export function groups(moves, limit) {
  const g = new Map();
  for (let i = moves.length; i--;) { const m = moves[i]; if (!g.has(m.ref)) g.set(m.ref, { ref: m.ref, m, all: [] }); g.get(m.ref).all.push(m); }
  return [...g.values()].sort((a, b) => b.m.ts - a.m.ts).slice(0, limit);
}
export function logRow(g, one) {
  const { m } = g, moved = m.type === 'transfer', list = moved ? g.all.filter((x) => m.rev ? x.qty > 0 : x.qty < 0) : g.all, sum = {};
  list.forEach((x) => { sum[x.item] = C.r4((sum[x.item] || 0) + x.qty); });
  const ids = Object.keys(sum), to = moved && g.all.find((x) => m.rev ? x.qty < 0 : x.qty > 0), from = moved && list[0];
  const what = one ? signed(moved ? Math.abs(sum[ids[0]]) : sum[ids[0]], app.item(ids[0])) : ids.length === 1 ? signed(moved ? Math.abs(sum[ids[0]]) : sum[ids[0]], app.item(ids[0])) : plural(ids.length, 'item');
  return html`<li><span>${m.rev ? 'Undone: ' : ''}${C.TYPES[m.type].label}${!one && html` <span class="mu">${ids.slice(0, 2).map((i) => app.item(i).name).join(', ')}${ids.length > 2 ? '…' : ''}</span>`}</span><b>${what}</b><small>${[`${day(m.ts)} ${time(m.ts)}`, m.by, moved && from && to ? `${app.place(from.loc)} to ${app.place(to.loc)}` : app.place(m.loc), m.reason, m.note !== 'Undone' && m.note].filter(Boolean).join(', ')}</small></li>`;
}
const a = { type: '', from: '', to: '', item: '', n: 60 };
const picked = () => app.state.moves.filter((m) => (!a.type || m.type === a.type) && (!a.item || m.item === a.item) && (!a.from || C.dayKey(m.ts) >= a.from) && (!a.to || C.dayKey(m.ts) <= a.to));
export const activity = {
  title: 'Activity',
  render(_, qs) {
    if (qs.has('item')) a.item = qs.get('item');
    const ms = picked(), gs = groups(ms, a.n), gone = new Set(app.state.moves.filter((m) => m.rev).map((m) => m.rev)), can = app.can('undo'), total = new Set(ms.map((m) => m.ref)).size;
    return html`<div class="bar-t"><label><span class="sr">Kind</span><select data-ch="a-f" data-k="type"><option value="">Everything</option>${Object.entries(C.TYPES).map(([k, t]) => html`<option value="${k}" ${raw(a.type === k ? 'selected' : '')}>${t.label}</option>`)}</select></label>
      <label><span class="sr">Item</span><select data-ch="a-f" data-k="item"><option value="">All items</option>${app.ov.rows.map((r) => html`<option value="${r.item.id}" ${raw(a.item === r.item.id ? 'selected' : '')}>${r.item.name}</option>`)}</select></label>
      <label><span class="sr">From day</span><input type="date" data-ch="a-f" data-k="from" value="${a.from}"></label><label><span class="sr">To day</span><input type="date" data-ch="a-f" data-k="to" value="${a.to}"></label><span class="sp"></span><button type="button" class="btn" data-act="a-csv">${icon('file')}Export</button></div>
      ${gs.length ? html`<div class="tw"><table class="fit"><thead><tr><th scope="col">When</th><th scope="col">What</th><th scope="col">Items</th><th scope="col" class="o">Place</th><th scope="col" class="o">Who</th><th><span class="sr">Undo</span></th></tr></thead><tbody>${gs.map((g) => { const { m } = g, moved = m.type === 'transfer', rows = moved ? g.all.filter((x) => (x.qty < 0) !== !!m.rev) : g.all, open = !m.rev && g.all.some((x) => !gone.has(x.id));
        return html`<tr><td>${day(m.ts)}<small>${time(m.ts)}</small></td><td>${m.rev ? 'Undone: ' : ''}${C.TYPES[m.type].label}${!open && !m.rev && html` ${badge('mute', 'return', 'Undone')}`}<small>${[m.reason, m.note !== 'Undone' && m.note].filter(Boolean).join(', ')}</small></td><td>${rows.slice().reverse().slice(0, 4).map((x) => html`<span style="display:block"><b class="num">${signed(moved ? Math.abs(x.qty) : x.qty, app.item(x.item))}</b> ${app.item(x.item).name}</span>`)}${rows.length > 4 && html`<small>and ${rows.length - 4} more</small>`}</td><td class="o">${[...new Set(g.all.slice().reverse().map((x) => app.place(x.loc)))].join(moved ? ' to ' : ', ')}</td><td class="o">${m.by}</td><td class="r">${can && open && html`<button type="button" class="btn sm" data-act="a-undo" data-ref="${g.ref}" aria-label="Undo ${C.TYPES[m.type].label}, ${day(m.ts)} ${time(m.ts)}">Undo</button>`}</td></tr>`; })}</tbody></table></div>${total > a.n && html`<p style="margin-top:14px"><button type="button" class="btn" data-act="a-more">Show more</button></p>`}` : empty('activity', 'Nothing here', 'No movement fits these filters.', html`<button type="button" class="btn" data-act="a-clear">Clear filters</button>`)}`;
  },
};
changes['a-f'] = (el) => { a[el.dataset.k] = el.value; a.n = 60; history.replaceState(null, '', '#/activity'); app.render(); };
acts['a-more'] = () => { a.n += 120; app.render(); };
acts['a-clear'] = () => { Object.assign(a, { type: '', from: '', to: '', item: '', n: 60 }); history.replaceState(null, '', '#/activity'); app.render(); };
acts['a-undo'] = (el) => confirm('Undo this?', 'Stocki adds an entry that cancels it. Both stay visible here.', 'Undo', () => { app.undo(el.dataset.ref); }, false);
export const movesCsv = (ms) => csv.stringify([['date', (m) => C.dayKey(m.ts)], ['time', (m) => time(m.ts)], ['type', (m) => (m.rev ? 'Undone: ' : '') + C.TYPES[m.type].label], ['item', (m) => app.item(m.item).name], ['sku', (m) => app.item(m.item).sku], ['place', (m) => app.place(m.loc)], ['qty', (m) => m.qty], ['unit', (m) => app.item(m.item).unit], ['unit cost', (m) => m.cost], ['use by', (m) => m.exp], ['batch', (m) => m.lot], ['reason', (m) => m.reason], ['note', (m) => m.note], ['by', (m) => m.by]], C.sortMoves(ms));
acts['a-csv'] = () => download(`stocki-activity-${C.dayKey(Date.now())}.csv`, movesCsv(picked()));

/* ---------- reports ---------- */
const TABS = [['value', 'Stock value'], ['use', 'Use'], ['waste', 'Waste'], ['expiry', 'Expiry'], ['abc', 'What matters'], ['slow', 'Slow stock']];
const sumBy = (rows, key, val) => { const o = {}; rows.forEach((r) => { const k = key(r); o[k] = (o[k] || 0) + val(r); }); return Object.entries(o).map(([name, value]) => ({ name, value })).sort((x, y) => y.value - x.value); };
const since = (n) => { const k = C.dayKey(C.addDays(Date.now(), -n)); return (m) => C.dayKey(m.ts) > k; };
const EXPORT = {};
const VIEW = {
  value() {
    const { ov } = app, rows = ov.rows.filter((r) => r.stock.total), cats = sumBy(rows, (r) => r.item.cat || 'No category', (r) => r.stock.value);
    EXPORT.f = () => csv.stringify([['item', (r) => r.item.name], ['category', (r) => r.item.cat], ['unit', (r) => r.item.unit], ...app.places.map((l) => [l.name, (r) => r.stock.byLoc[l.id] || 0]), ['total', (r) => r.stock.total], ['average cost', (r) => C.r4(r.stock.avg)], ['value', (r) => Math.round(r.stock.value * 100) / 100]], rows);
    return html`<div class="cols"><section class="pan"><h2>By place</h2><div class="tw"><table><thead><tr><th scope="col">Category</th>${app.places.map((l) => html`<th scope="col" class="r">${l.name}</th>`)}<th scope="col" class="r">Total</th></tr></thead><tbody>${cats.map((c) => { const rs = rows.filter((r) => (r.item.cat || 'No category') === c.name); return html`<tr><td>${c.name}</td>${app.places.map((l) => html`<td class="r">${money(rs.reduce((x, r) => x + Math.max(0, r.stock.byLoc[l.id] || 0) * r.stock.avg, 0), 0)}</td>`)}<td class="r"><b>${money(c.value, 0)}</b></td></tr>`; })}</tbody><tfoot><tr><td>Total</td>${app.places.map((l) => html`<td class="r">${money(rows.reduce((x, r) => x + Math.max(0, r.stock.byLoc[l.id] || 0) * r.stock.avg, 0), 0)}</td>`)}<td class="r">${money(ov.value, 0)}</td></tr></tfoot></table></div></section>
      <section class="pan"><h2>Most money in</h2>${ranked([...rows].sort((x, y) => y.stock.value - x.stock.value).slice(0, 8).map((r) => ({ name: r.item.name, href: `#/item/${r.item.id}`, value: r.stock.value, sub: qty(r.stock.total, r.item) })), (v) => money(v, 0))}</section></div><p class="hint" style="margin-top:14px">Valued at the average price you paid, without VAT.</p>`;
  },
  use() { return flow(['use', 'sale'], 'Stock used and sold per week', 'Used most', (m) => app.item(m.item).cat || 'No category', 'By category'); },
  waste() {
    const ms = C.effective(app.state.moves).filter(since(28)), w = ms.filter((m) => m.type === 'waste').reduce((x, m) => x - m.qty * m.cost, 0), u = ms.filter((m) => m.type === 'use' || m.type === 'sale').reduce((x, m) => x - m.qty * m.cost, 0);
    return html`<p style="margin-bottom:16px">In the last four weeks you threw away <b>${money(w)}</b>${u > 0 && html`, or <b>${(w / (u + w) * 100).toFixed(1)}%</b> of everything that left the shelves`}.</p>${flow(['waste'], 'Waste per week', 'Wasted most', (m) => m.reason || 'No reason', 'By reason')}`;
  },
  expiry() {
    const list = C.expiring(app.ov.proj, app.state.items, 30);
    EXPORT.f = () => csv.stringify([['item', (e) => e.item.name], ['use by', (e) => e.exp], ['batch', (e) => e.lot], ['place', (e) => app.place(e.loc)], ['left', (e) => e.qty], ['unit', (e) => e.item.unit], ['value', (e) => Math.round(e.value * 100) / 100]], list);
    if (!list.length) return empty('clock', 'Nothing expires in the next 30 days', 'Only items with “Track expiry dates” appear here.');
    return html`<div class="tw"><table class="fit"><thead><tr><th scope="col">Item</th><th scope="col">Use by</th><th scope="col" class="o">Place</th><th scope="col" class="r">Left</th><th scope="col" class="r o">Value</th><th><span class="sr">Action</span></th></tr></thead><tbody>${list.map((e) => html`<tr><td><a class="nm" href="#/item/${e.item.id}">${e.item.name}</a>${e.lot && html`<small>Batch ${e.lot}</small>`}</td><td>${date(e.exp)}<small>${e.left < 0 ? badge('bad', 'warn', `Past, ${inDays(e.left)}`) : e.left <= app.ov.settings.expiryDays ? badge('low', 'clock', inDays(e.left)) : inDays(e.left)}</small></td><td class="o">${app.place(e.loc)}</td><td class="r">${qty(e.qty, e.item)}</td><td class="r o">${money(e.value)}</td><td class="r">${e.left < 0 && app.can('move') && html`<button type="button" class="btn sm" data-act="r-bin" data-item="${e.item.id}" data-loc="${e.loc}" data-lot="${e.lot}" data-exp="${e.exp}" data-q="${e.qty}">Throw away</button>`}</td></tr>`)}</tbody></table></div>`;
  },
  abc() {
    const rows = C.classify(app.ov).filter((r) => r.used), w = app.ov.settings.window;
    EXPORT.f = () => csv.stringify([['item', (r) => r.item.name], ['class', (r) => r.abc + r.xyz], ['value used', (r) => Math.round(r.used * 100) / 100], ['in stock value', (r) => Math.round(r.stock.value * 100) / 100]], rows);
    if (!rows.length) return empty('reports', 'Not enough history yet', 'After some weeks of use you see here which items carry your business.');
    const n = rows.filter((r) => r.abc === 'A').length;
    return html`<p style="margin-bottom:16px;max-width:70ch"><b>${plural(n, 'item')}</b> make up about 80% of what you spend. Count these every week and compare prices for them first. Steady items can be ordered by the suggestion; look twice at the changeable ones.</p>
      <div class="tw"><table class="fit"><thead><tr><th scope="col">Item</th><th scope="col">Group</th><th scope="col">Use is</th><th scope="col" class="r">Used in ${w} days</th><th scope="col" class="r o">In stock</th></tr></thead><tbody>${rows.map((r) => html`<tr><td><a class="nm" href="#/item/${r.item.id}">${r.item.name}</a></td><td><b>${r.abc}</b> <span class="mu o">${{ A: 'most of the money', B: 'middle', C: 'small money' }[r.abc]}</span></td><td>${{ X: 'steady', Y: 'a bit uneven', Z: 'changeable' }[r.xyz] || 'too new to say'}</td><td class="r">${money(r.used, 0)}</td><td class="r o">${money(r.stock.value, 0)}</td></tr>`)}</tbody></table></div>`;
  },
  slow() {
    const last = {}; C.effective(app.state.moves).forEach((m) => { if (m.type === 'use' || m.type === 'sale') last[m.item] = Math.max(last[m.item] || 0, m.ts); });
    const rows = app.ov.rows.filter((r) => r.stock.total > 0 && (r.plan.cover == null || r.plan.cover > 60)).sort((x, y) => y.stock.value - x.stock.value);
    EXPORT.f = () => csv.stringify([['item', (r) => r.item.name], ['in stock', (r) => r.stock.total], ['unit', (r) => r.item.unit], ['value', (r) => Math.round(r.stock.value * 100) / 100], ['last used', (r) => last[r.item.id] ? C.dayKey(last[r.item.id]) : '']], rows);
    if (!rows.length) return empty('check', 'No slow stock', 'Everything you have will be used within two months.');
    return html`<p style="margin-bottom:16px"><b>${money(rows.reduce((x, r) => x + r.stock.value, 0))}</b> sits in items that will last more than two months or are not used at all.</p><div class="tw"><table class="fit"><thead><tr><th scope="col">Item</th><th scope="col" class="r">In stock</th><th scope="col">Lasts</th><th scope="col" class="o">Last used</th><th scope="col" class="r">Value</th></tr></thead><tbody>${rows.map((r) => html`<tr><td><a class="nm" href="#/item/${r.item.id}">${r.item.name}</a></td><td class="r">${qty(r.stock.total, r.item)}</td><td>${r.plan.cover == null ? 'not used lately' : r.plan.cover > 365 ? 'over a year' : plural(Math.round(r.plan.cover), 'day')}</td><td class="o">${last[r.item.id] ? date(last[r.item.id]) : 'Never'}</td><td class="r">${money(r.stock.value)}</td></tr>`)}</tbody></table></div>`;
  },
};
function flow(types, title, top, key, by) {
  const ms = C.effective(app.state.moves).filter((m) => types.includes(m.type)).filter(since(28)), val = (m) => -m.qty * (m.cost || 0);
  const it = Object.entries(ms.reduce((o, m) => { const x = (o[m.item] ||= { v: 0, n: 0 }); x.v += val(m); x.n -= m.qty; return o; }, {})).sort((x, y) => y[1].v - x[1].v);
  EXPORT.f = () => csv.stringify([['item', (r) => app.item(r[0]).name], ['quantity', (r) => C.r4(r[1].n)], ['unit', (r) => app.item(r[0]).unit], ['cost', (r) => Math.round(r[1].v * 100) / 100]], it);
  return html`<div class="cols"><div class="stack"><section class="pan"><h2>${title}</h2><p class="hint">Purchase cost, last twelve weeks</p>${weeklyChart(types, title)}</section><section class="pan"><h2>${by}</h2><p class="hint">Last four weeks</p>${ranked(sumBy(ms, key, val), (v) => money(v, 0))}</section></div>
    <section class="pan"><h2>${top}</h2><p class="hint">Last four weeks</p>${it.length ? ranked(it.slice(0, 12).map(([id, x]) => ({ name: app.item(id).name, href: `#/item/${id}`, value: x.v, sub: qty(x.n, app.item(id)) })), (v) => money(v, 0)) : html`<p class="mu">Nothing recorded.</p>`}</section></div>`;
}
export const reports = {
  title: 'Reports',
  render(tab) { const t = VIEW[tab] ? tab : 'value'; EXPORT.f = null; const body = VIEW[t](); return html`<div style="display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap"><nav class="seg" aria-label="Report" style="flex:1 1 auto">${TABS.map(([k, n]) => html`<a href="#/reports/${k}" ${raw(k === t ? 'aria-current="page"' : '')}>${n}</a>`)}</nav><button type="button" class="btn" data-act="r-csv" data-t="${t}">${icon('file')}Export</button></div>${body}`; },
};
acts['r-csv'] = (el) => { if (EXPORT.f) download(`stocki-${el.dataset.t}-${C.dayKey(Date.now())}.csv`, EXPORT.f()); };
acts['r-bin'] = (el) => { const x = el.dataset, it = app.item(x.item); confirm(`Throw away ${qty(+x.q, it)} of ${it.name}?`, `It is recorded as waste with the reason “Expired”.`, 'Throw away', () => { app.record({ type: 'waste', loc: x.loc, reason: 'Expired', lines: [{ item: x.item, qty: +x.q, lot: x.lot, exp: x.exp }] }, 'Recorded as waste.'); }); };
