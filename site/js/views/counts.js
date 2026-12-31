import * as C from '../core.js';
import * as csv from '../csv.js';
import { html, raw, icon, badge, qty, q, signed, money, date, field, dialog, confirm, empty, toast, plural, pct, download } from '../ui.js';
import { app, acts, changes, inputs, go } from '../ctx.js';

export const counts = {
  title: 'Stock counts',
  render() {
    const list = Object.values(app.state.counts).sort((a, b) => b.created - a.created), can = app.can('count');
    const btn = can && html`<button type="button" class="btn main" data-act="cnt-new">${icon('plus')}Start a count</button>`;
    if (!list.length) return empty('counts', 'Count what is really there', 'Stocki compares your count with the book and corrects the difference. Counting a few shelves every week beats one long night a year.', btn);
    return html`<div class="bar-t"><span class="mu">Count one place at a time. Deliveries and sales can go on meanwhile.</span><span class="sp"></span>${btn}</div>
      <div class="tw"><table class="fit"><thead><tr><th scope="col">Count</th><th scope="col">Place</th><th scope="col" class="r o">Exact</th><th scope="col" class="r">Difference</th><th scope="col">Status</th></tr></thead><tbody>${list.map((c) => { const r = C.countResult(c, app.ov.proj, app.state.items); return html`<tr data-href="#/count/${c.id}"><td><a class="nm" href="#/count/${c.id}">${c.no}</a><small>${date(c.created)}, ${c.by}</small></td><td>${app.place(c.loc)}${c.cat && html`<small>${c.cat}</small>`}</td><td class="r o">${c.status === 'posted' ? pct(r.accuracy) : '–'}</td><td class="r">${c.status === 'posted' ? money(r.diff) : '–'}</td><td>${c.status === 'posted' ? badge('ok', 'check', 'Finished') : badge('low', 'clock', `${r.counted} of ${r.total}`)}</td></tr>`; })}</tbody></table></div>`;
  },
};
acts['cnt-new'] = () => dialog({ title: 'Start a count', ok: 'Start', body: html`<div class="form">${field({ label: 'Place', name: 'loc', options: app.places.map((l) => [l.id, l.name]) })}${field({ label: 'Category', name: 'cat', options: [['', 'Everything'], ...app.cats.map((c) => [c, c])] })}${field({ label: 'Hide what the book says', name: 'blind', type: 'check', wide: true, hint: 'People count more honestly when they do not see the expected number.' })}</div>`,
  submit(v) {
    if (!v.loc) throw new Error('Add a place first, under Settings.');
    const lines = C.countLines(app.state, app.ov.proj, v.loc, v.cat);
    if (!lines.length) throw new Error('There are no items in this place and category.');
    const c = { id: C.uid('cnt-'), no: C.nextNo('SC', app.state.counts), loc: v.loc, cat: v.cat, blind: v.blind, status: 'open', created: Date.now(), by: app.by, lines };
    app.put('counts', c); go(`#/count/${c.id}`);
  } });
let find = '';
const shown = (c) => c.lines.map((l, i) => ({ l, i, it: app.item(l.item) })).filter(({ it }) => !find || `${it.name} ${it.sku} ${it.barcode}`.toLowerCase().includes(find.toLowerCase()));
const row = (c, { l, i, it }) => html`<li class="${l.counted != null ? 'done' : ''}"><label for="n${i}"><b>${it.name}</b><small style="display:block">${[l.exp && `Use by ${date(l.exp)}`, l.lot && `Batch ${l.lot}`, !c.blind && `Book: ${qty(C.bookQty(app.ov.proj, app.state.items, c.loc, l), it)}`, c.blind && it.pack > 0 && `${it.packName || 'Pack'} of ${it.pack}`].filter(Boolean).join(', ')}</small></label><span class="sfx"><input id="n${i}" inputmode="decimal" autocomplete="off" data-ch="cnt-l" data-id="${c.id}" data-i="${i}" value="${l.counted ?? ''}"><em>${it.unit}</em></span></li>`;
export const count = {
  title: (id) => app.state.counts[id]?.no || 'Count',
  render(id) {
    const c = app.state.counts[id];
    if (!c) return empty('counts', 'This count is gone', 'It may have been removed on another device.', html`<a class="btn" href="#/counts">All counts</a>`);
    const r = C.countResult(c, app.ov.proj, app.state.items), open = c.status === 'open', boss = app.can('adjust');
    const head = html`<div class="head"><a class="icb bk" href="#/counts" aria-label="All counts">${icon('back')}</a><h2>${app.place(c.loc)}</h2><span class="mu">${c.cat || 'Everything'}</span><span class="sp"></span>${open ? boss && html`<button type="button" class="btn sm" data-act="cnt-del" data-id="${id}">Discard</button>` : html`<button type="button" class="btn sm" data-act="cnt-csv" data-id="${id}">${icon('file')}Export</button>`}</div>`;
    if (open) return html`${head}<div class="bar-t"><label class="find"><span class="sr">Find in this count</span>${icon('search')}<input type="search" id="c-find" data-in="c-find" data-find placeholder="Name, code or barcode" value="${find}" autocomplete="off"></label></div>
      <ul class="cl" id="c-list">${shown(c).map((x) => row(c, x))}</ul>
      <div class="act"><b class="num">${r.counted} of ${r.total}</b><div class="prog" aria-hidden="true"><i style="width:${r.counted / r.total * 100}%"></i></div>${boss ? html`<button type="button" class="btn main" data-act="cnt-done" data-id="${id}" ${raw(r.counted ? '' : 'disabled')}>Review and finish</button>` : html`<span class="hint">Saved as you type. A manager finishes the count.</span>`}</div>`;
    return html`${head}<section class="pan" style="margin-bottom:16px"><dl class="facts"><div><dt>Finished</dt><dd>${date(c.posted)}<small>by ${c.postedBy}</small></dd></div><div><dt>Counted</dt><dd>${r.counted} of ${r.total}</dd></div><div><dt>Exactly right</dt><dd>${pct(r.accuracy)}</dd></div><div><dt>Difference in value</dt><dd>${money(r.diff)}</dd></div></dl></section>${diffs(c, false)}`;
  },
};
function diffs(c, onlyOff) {
  const rows = c.lines.filter((l) => l.counted != null).map((l) => { const it = app.item(l.item), d = C.r4(l.counted - l.book); return { l, it, d, v: d * (C.stockOf(app.ov.proj, l.item).avg || it.cost || 0) }; }).filter((x) => !onlyOff || x.d).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  return html`<div class="tw"><table><thead><tr><th scope="col">Item</th><th scope="col" class="r">Book</th><th scope="col" class="r">Counted</th><th scope="col" class="r">Difference</th><th scope="col" class="r">Value</th></tr></thead><tbody>${rows.map((x) => html`<tr><td>${x.it.name}${x.l.exp && html`<small>Use by ${date(x.l.exp)}</small>`}</td><td class="r">${q(x.l.book)}</td><td class="r">${q(x.l.counted)}</td><td class="r">${x.d ? html`<b>${signed(x.d, x.it)}</b>` : badge('ok', 'check', 'Same')}</td><td class="r">${x.d ? money(x.v) : ''}</td></tr>`)}</tbody></table></div>`;
}
inputs['c-find'] = (el) => { find = el.value; const c = app.state.counts[location.hash.split('/')[2]]; document.getElementById('c-list').innerHTML = String(html`${shown(c).map((x) => row(c, x))}`); };
changes['cnt-l'] = (el) => {
  const c = app.state.counts[el.dataset.id], i = +el.dataset.i, v = el.value.trim() === '' ? null : C.num(el.value);
  if (v !== null && !(v >= 0)) { el.setAttribute('aria-invalid', 'true'); toast('Enter a number of zero or more.', { tone: 'bad' }); return; }
  if (c.lines[i].counted === v) return;
  app.save({ docs: [{ coll: 'counts', id: c.id, patch: { line: i, counted: v === null ? null : C.r4(v), book: v === null ? null : C.bookQty(app.ov.proj, app.state.items, c.loc, c.lines[i]) } }] });
};
acts['cnt-del'] = (el) => { const c = app.state.counts[el.dataset.id], held = app.hold('counts', c.id); confirm('Discard this count?', 'The numbers typed so far are lost. Stock stays as it is.', 'Discard', () => { app.save({ docs: [{ ...held, deleted: true }] }); go('#/counts'); }); };
acts['cnt-done'] = (el) => {
  const id = el.dataset.id, c = app.state.counts[id], held = app.hold('counts', id), r = C.countResult(c, app.ov.proj, app.state.items), missing = r.total - r.counted, off = r.counted - r.exact;
  dialog({ title: 'Finish the count', wide: true, ok: 'Correct the stock', body: html`<p>${off ? `${plural(off, 'line differs', 'lines differ')} from the book, ${money(r.diff)} in value.` : 'Everything matches the book.'} ${missing > 0 && html`<b>${plural(missing, 'line was', 'lines were')} not counted and will stay as they are.</b>`}</p>${off > 0 && diffs(c, true)}`,
    submit() { const out = C.postCount(c, { proj: app.ov.proj, items: app.state.items, by: app.by }); app.save({ docs: [{ ...held, data: out.count }], moves: out.moves }); toast('Count finished. Stock now matches what you counted.'); } });
};
acts['cnt-csv'] = (el) => { const c = app.state.counts[el.dataset.id]; download(`${c.no}.csv`, csv.stringify([['item', (l) => app.item(l.item).name], ['sku', (l) => app.item(l.item).sku], ['use by', (l) => l.exp], ['batch', (l) => l.lot], ['unit', (l) => app.item(l.item).unit], ['book', (l) => l.book], ['counted', (l) => l.counted], ['difference', (l) => l.counted == null ? null : C.r4(l.counted - l.book)]], c.lines)); };
