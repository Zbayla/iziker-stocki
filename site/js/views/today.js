import * as C from '../core.js';
import { html, icon, money, n0, plural, shortDate, inDays } from '../ui.js';
import { app } from '../ctx.js';
import { chart, ranked } from '../charts.js';
import { groups, logRow } from './reports.js';

export function tasks() {
  const { ov, state } = app, today = C.dayKey(Date.now()), out = [], order = app.can('order');
  const add = (tone, ic, title, text, href, act) => out.push({ tone, ic, title, text, href, act });
  const names = (rows) => rows.slice(0, 3).map((r) => (r.item || r).name).join(', ') + (rows.length > 3 ? ` and ${rows.length - 3} more` : '');
  const neg = ov.rows.filter((r) => r.plan.status === 'negative'), out0 = ov.rows.filter((r) => r.plan.status === 'out');
  const need = ov.rows.filter((r) => r.plan.order > 0 && r.plan.status !== 'out' && r.plan.status !== 'negative');
  const exp = C.expiring(ov.proj, state.items, ov.settings.expiryDays), gone = exp.filter((e) => e.left < 0), soon = exp.filter((e) => e.left >= 0);
  const pos = Object.values(state.pos).filter((p) => p.status === 'sent' || p.status === 'partial');
  if (neg.length) add('bad', 'warn', `${plural(neg.length, 'item')} below zero`, `${names(neg)}. More was taken out than was ever recorded coming in. Count them.`, '#/counts', 'Count');
  if (out0.length) add('bad', 'x', `${plural(out0.length, 'item')} out of stock`, names(out0), order ? '#/orders' : '#/items?s=need', order ? 'Order' : 'See items');
  if (gone.length) add('bad', 'waste', `${plural(gone.length, 'batch', 'batches')} past the date`, names(gone), '#/reports/expiry', 'Check');
  pos.filter((p) => p.expected && p.expected < today).forEach((p) => add('bad', 'orders', `Late delivery from ${app.supplier(p.supplier)}`, `${p.no} was due ${inDays(C.daysBetween(today, p.expected))}.`, `#/order/${p.id}`, 'Open'));
  if (need.length) add('low', 'down', `${plural(need.length, 'item')} to order`, names(need), order ? '#/orders' : '#/items?s=need', order ? 'Order' : 'See items');
  if (soon.length) add('low', 'clock', `${plural(soon.length, 'batch', 'batches')} to use soon`, soon.slice(0, 3).map((e) => `${e.item.name} ${inDays(e.left)}`).join(', ') + (soon.length > 3 ? ` and ${soon.length - 3} more` : ''), '#/reports/expiry', 'Check');
  Object.values(state.counts).filter((c) => c.status === 'open').forEach((c) => add('', 'counts', `Stock count open: ${app.place(c.loc)}`, `${c.lines.filter((l) => l.counted != null).length} of ${c.lines.length} counted.`, `#/count/${c.id}`, 'Continue'));
  pos.filter((p) => !p.expected || p.expected >= today).sort((a, b) => (a.expected || '9').localeCompare(b.expected || '9')).slice(0, 3)
    .forEach((p) => add('', 'orders', `${app.supplier(p.supplier)} ${p.expected ? `arrives ${inDays(C.daysBetween(today, p.expected))}` : 'on its way'}`, `${p.no}, ${plural(p.lines.length, 'item')}`, `#/order/${p.id}`, 'Receive'));
  return out;
}
export function weeklyChart(types, title) {
  const data = C.weekly(app.state.moves, types).map((w) => ({ label: `Week from ${shortDate(w.from)}`, short: shortDate(w.from), value: w.value }));
  return chart({ kind: 'bars', title, summary: `Twelve weeks, last week ${money(data.at(-1).value, 0)}.`, head: ['Week', 'Cost'], data, fmt: (v) => money(v, 0), axis: (v) => n0(v) });
}
export default {
  title: 'Today',
  render() {
    const { ov, state } = app, list = tasks(), can = app.can('move');
    if (!ov.rows.length) return html`<div class="empty">${icon('items')}<h2>Start with your items</h2><p>Add the things you keep in stock, or bring them in from a spreadsheet. Then record what you have.</p>
      ${app.can('edit') && html`<a class="btn main" href="#/items">Add items</a><a class="btn" href="#/setup/data">Import a spreadsheet</a>`}</div>`;
    const byPlace = app.places.map((l) => ({ name: l.name, href: `#/items?p=${l.id}`, value: ov.rows.reduce((a, r) => a + Math.max(0, r.stock.byLoc[l.id] || 0) * r.stock.avg, 0) })).sort((a, b) => b.value - a.value);
    const q = [['receive', 'Receive'], ['use', 'Use'], ['waste', 'Waste'], ['transfer', 'Transfer']];
    return html`${can && html`<nav class="quick" aria-label="Record">${q.map(([k, t]) => html`<a href="#/move/${k}">${icon(k)}${t}</a>`)}<a href="#/counts">${icon('counts')}Count</a></nav>`}
      <div class="cols"><div class="stack">
        <section class="pan"><h2>${list.length ? 'Needs you' : 'All good'}</h2>${list.length ? html`<ul class="todo">${list.map((t) => html`<li><span class="sq ${t.tone}">${icon(t.ic)}</span><div><b>${t.title}</b><p>${t.text}</p></div><a class="btn sm" href="${t.href}" aria-label="${t.act}: ${t.title}">${t.act}</a></li>`)}</ul>` : html`<p class="mu">Nothing is low, late or about to expire.</p>`}</section>
        <section class="pan"><h2>Stock used and sold</h2><p class="hint">Purchase cost per week</p>${weeklyChart(['use', 'sale'], 'Stock used and sold per week')}</section>
      </div><div class="stack">
        <section class="pan"><h2>Stock value ${money(ov.value, 0)}</h2>${ranked(byPlace, (v) => money(v, 0))}</section>
        <section class="pan"><h2>Latest activity</h2><ul class="log">${groups(state.moves, 6).map((g) => logRow(g))}</ul><p style="margin-top:12px"><a href="#/activity">All activity</a></p></section>
      </div></div>`;
  },
};
