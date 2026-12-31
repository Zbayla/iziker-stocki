import * as C from '../core.js';
import { html, raw, icon, badge, qty, q, money, cost, date, inDays, field, dialog, confirm, empty, toast, printPage } from '../ui.js';
import { app, acts, go } from '../ctx.js';

const TONE = { draft: ['mute', 'adjust', 'Draft'], sent: ['low', 'orders', 'On its way'], partial: ['low', 'orders', 'Part delivered'], received: ['ok', 'check', 'Delivered'], cancelled: ['mute', 'x', 'Cancelled'] };
const state = (p) => badge(...TONE[p.status]);
const packs = (n, it) => it.pack > 0 ? `${q(n / it.pack)} × ${it.packName || 'pack'}` : '';
let all = false;
export const orders = {
  title: 'Orders',
  render() {
    const sug = C.suggestions(app.ov, app.state.suppliers), can = app.can('order'), list = Object.values(app.state.pos).sort((a, b) => b.created - a.created);
    const open = list.filter((p) => ['draft', 'sent', 'partial'].includes(p.status)), done = list.filter((p) => !open.includes(p)), drafted = new Set(open.filter((p) => p.status === 'draft').map((p) => p.supplier));
    const table = (rows) => html`<div class="tw"><table class="fit"><thead><tr><th scope="col">Order</th><th scope="col">Supplier</th><th scope="col" class="o">Expected</th><th scope="col" class="r o">Total</th><th scope="col">Status</th></tr></thead><tbody>${rows.map((p) => html`<tr data-href="#/order/${p.id}"><td><a class="nm" href="#/order/${p.id}">${p.no}</a><small>${date(p.created)}</small></td><td>${app.supplier(p.supplier)}</td><td class="o">${p.expected ? date(p.expected) : '–'}</td><td class="r o">${money(C.poTotal(p))}</td><td>${state(p)}</td></tr>`)}</tbody></table></div>`;
    return html`<div class="bar-t"><h2>Suggested</h2><span class="sp"></span>${can && html`<button type="button" class="btn" data-act="po-new">${icon('plus')}Empty order</button>`}</div>
      ${sug.length ? html`<div class="cols even" style="margin-bottom:28px">${sug.map((g) => html`<section class="pan"><div class="head" style="margin-bottom:8px"><h3>${g.supplier?.name || 'No supplier set'}</h3><span class="sp"></span><b class="num">${money(g.total)}</b></div>
        <div class="tw" style="margin-bottom:0"><table class="mini"><thead><tr><th scope="col">Item</th><th scope="col" class="r">Left</th><th scope="col" class="r">Order</th></tr></thead><tbody>${g.lines.map((l) => html`<tr><td><a class="nm" href="#/item/${l.item.id}">${l.item.name}</a></td><td class="r">${qty(l.stock.total, l.item)}</td><td class="r"><b>${qty(l.qty, l.item)}</b><small>${packs(l.qty, l.item)}</small></td></tr>`)}</tbody></table></div>
        ${can && html`<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding-top:32px"><button type="button" class="btn main" data-act="po-suggest" data-sup="${g.supplier?.id || ''}">Make this order</button>${drafted.has(g.supplier?.id) && html`<span class="hint">There is already a draft for this supplier.</span>`}${g.supplier?.minOrder > g.total && html`<span class="hint">Their minimum is ${money(g.supplier.minOrder, 0)}.</span>`}</div>`}</section>`)}</div>`
        : html`<p class="mu" style="margin-bottom:28px">Nothing is under its reorder point. Suggestions appear here by themselves.</p>`}
      <h2 style="margin-bottom:12px">Open</h2>${open.length ? table(open) : html`<p class="mu">No open orders.</p>`}
      ${done.length > 0 && html`<h2 style="margin:28px 0 12px">Finished</h2>${table(all ? done : done.slice(0, 8))}${done.length > 8 && !all && html`<p style="margin-top:12px"><button type="button" class="btn" data-act="po-all">Show all ${done.length}</button></p>`}`}`;
  },
};
acts['po-all'] = () => { all = true; app.render(); };
const expect = (sup) => C.dayKey(C.addDays(Date.now(), app.state.suppliers[sup]?.lead ?? 3));
function create(supplier, lines, loc) {
  const p = { id: C.uid('po-'), no: C.nextNo('PO', app.state.pos), supplier, loc, status: 'draft', created: Date.now(), expected: expect(supplier), note: '', by: app.by, lines };
  app.put('pos', p); go(`#/order/${p.id}`);
}
acts['po-suggest'] = (el) => {
  const g = C.suggestions(app.ov, app.state.suppliers).find((x) => (x.supplier?.id || '') === el.dataset.sup);
  const homes = g.lines.map((l) => l.item.home).filter(Boolean), loc = homes.sort((a, b) => homes.filter((x) => x === b).length - homes.filter((x) => x === a).length)[0] || app.places[0]?.id;
  create(g.supplier?.id || '', g.lines.map((l) => ({ item: l.item.id, qty: l.qty, cost: l.cost, got: 0 })), loc);
};
acts['po-new'] = () => dialog({ title: 'New order', ok: 'Create', body: html`<div class="form">${field({ label: 'Supplier', name: 'sup', wide: true, options: [['', 'No supplier'], ...Object.values(app.state.suppliers).map((s) => [s.id, s.name])] })}${field({ label: 'Deliver to', name: 'loc', wide: true, options: app.places.map((l) => [l.id, l.name]) })}</div>`,
  submit(v) { if (!v.loc) throw new Error('Add a place first, under Settings.'); create(v.sup, [], v.loc); } });

export const order = {
  title: (id) => app.state.pos[id]?.no || 'Order',
  render(id) {
    const p = app.state.pos[id];
    if (!p) return empty('orders', 'This order is gone', 'It may have been removed on another device.', html`<a class="btn" href="#/orders">All orders</a>`);
    const s = app.state.suppliers[p.supplier], draft = p.status === 'draft', can = app.can('order'), open = p.status === 'sent' || p.status === 'partial', today = C.dayKey(Date.now());
    const due = p.expected && open ? inDays(C.daysBetween(today, p.expected)) : '', total = C.poTotal(p), choose = app.ov.rows.filter((r) => !p.lines.some((l) => l.item === r.item.id)).sort((a, b) => (b.item.supplier === p.supplier) - (a.item.supplier === p.supplier) || a.item.name.localeCompare(b.item.name));
    return html`<div class="head"><a class="icb bk" href="#/orders" aria-label="All orders">${icon('back')}</a>${state(p)}<b>${app.supplier(p.supplier)}</b><span class="sp"></span>
        ${p.lines.length > 0 && html`<button type="button" class="btn sm" data-act="po-print" data-id="${id}">${icon('print')}Print</button>`}${can && open && html`<button type="button" class="btn sm" data-act="po-close" data-id="${id}">${p.status === 'partial' ? 'Rest is not coming' : 'Cancel order'}</button>`}${can && draft && html`<button type="button" class="btn sm" data-act="po-del" data-id="${id}">Delete draft</button>`}</div>
      <section class="pan" style="margin-bottom:16px"><dl class="facts"><div><dt>Deliver to</dt><dd>${app.place(p.loc)}</dd></div><div><dt>Expected</dt><dd>${p.expected ? date(p.expected) : 'Not set'}${due && html`<small>${due}</small>`}</dd></div><div><dt>Total without VAT</dt><dd>${money(total)}</dd></div><div><dt>Made by</dt><dd>${p.by || '–'}<small>${date(p.created)}</small></dd></div></dl>${p.note && html`<p style="margin-top:12px">${p.note}</p>`}
        ${can && (draft || open) && html`<p style="margin-top:14px"><button type="button" class="btn sm" data-act="po-edit" data-id="${id}">Change place, date or note</button></p>`}</section>
      <div class="tw"><table><thead><tr><th scope="col">Item</th><th scope="col" class="r">Ordered</th>${!draft && html`<th scope="col" class="r">Delivered</th>`}<th scope="col" class="r">Cost</th><th scope="col" class="r">Total</th>${draft && can && html`<th><span class="sr">Remove</span></th>`}</tr></thead>
        <tbody>${p.lines.map((l, i) => { const it = app.item(l.item); return html`<tr><td><a class="nm" href="#/item/${l.item}">${it.name}</a><small>${[it.sku, packs(l.qty, it)].filter(Boolean).join(', ')}</small></td>
          ${draft && can ? html`<td class="r"><span class="sfx" style="width:128px;margin-left:auto"><input class="r" inputmode="decimal" aria-label="Quantity of ${it.name}" id="po-${l.item}-qty" data-ch="po-line" data-id="${id}" data-i="${i}" data-f="qty" value="${l.qty}"><em>${it.unit}</em></span></td><td class="r"><input class="r" style="width:96px" inputmode="decimal" aria-label="Cost of ${it.name}" id="po-${l.item}-cost" data-ch="po-line" data-id="${id}" data-i="${i}" data-f="cost" value="${l.cost ?? ''}"></td>`
            : html`<td class="r">${qty(l.qty, it)}</td>${!draft && html`<td class="r">${l.got >= l.qty ? badge('ok', 'check', q(l.got)) : q(l.got || 0)}</td>`}<td class="r">${cost(l.cost || 0)}</td>`}<td class="r">${money(l.qty * (l.cost || 0))}</td>${draft && can && html`<td><button type="button" class="icb" data-act="po-rm" data-id="${id}" data-i="${i}" aria-label="Remove ${it.name}">${icon('x')}</button></td>`}</tr>`; })}
          ${!p.lines.length && html`<tr><td colspan="5" class="mu">No items yet.</td></tr>`}</tbody></table></div>
      ${draft && can && choose.length > 0 && html`<div class="bar-t" style="margin-top:14px"><label for="po-add" class="sr">Item to add</label><select id="po-add" style="max-width:360px;flex:1">${choose.map((r) => html`<option value="${r.item.id}">${r.item.name}${r.item.supplier === p.supplier ? '' : ` (${app.supplier(r.item.supplier)})`}</option>`)}</select><button type="button" class="btn" data-act="po-add" data-id="${id}">${icon('plus')}Add item</button></div>`}
      ${s?.minOrder > total && draft && p.lines.length > 0 && html`<p class="hint" style="margin-top:12px">${s.name} asks for at least ${money(s.minOrder, 0)}. ${money(s.minOrder - total)} is missing.</p>`}
      ${draft && can && html`<div class="act"><span class="hint">Send it to the supplier, then mark it as sent.</span><span class="sp"></span>${s?.email && html`<a class="btn" href="${mail(p, s)}">${icon('mail')}Write email</a>`}<button type="button" class="btn main" data-act="po-sent" data-id="${id}" ${raw(p.lines.length ? '' : 'disabled')}>Mark as sent</button></div>`}
      ${open && app.can('move') && html`<div class="act"><span class="hint">Check the delivery against this list.</span><span class="sp"></span><button type="button" class="btn main" data-act="po-get" data-id="${id}">${icon('receive')}Receive delivery</button></div>`}`;
  },
};
function mail(p, s) {
  const rows = p.lines.map((l) => { const it = app.item(l.item), k = Number.isInteger(C.r4(l.qty / it.pack)) && packs(l.qty, it); return `- ${it.name}${it.sku ? ` (${it.sku})` : ''}: ${qty(l.qty, it)}${k ? ` = ${k}` : ''}`; });
  const text = `Hello,\n\nWe would like to order (${p.no}):\n\n${rows.join('\n')}\n\nDelivery${p.expected ? ` by ${date(p.expected)}` : ''} to ${app.ov.settings.name}, ${app.place(p.loc)}.${p.note ? `\n${p.note}` : ''}\n\nPlease confirm. Thank you,\n${p.by || ''}\n${app.ov.settings.name}`;
  return `mailto:${encodeURIComponent(s.email).replace('%40', '@')}?subject=${encodeURIComponent(`Order ${p.no}, ${app.ov.settings.name}`)}&body=${encodeURIComponent(text)}`;
}
const po = (el) => app.state.pos[el.dataset.id];
export const poLine = (el) => {
  const p = po(el), x = C.num(el.value);
  if (!Number.isFinite(x) || x < 0 || (el.dataset.f === 'qty' && !x)) { el.setAttribute('aria-invalid', 'true'); toast('Enter a number above zero.', { tone: 'bad' }); return; }
  app.put('pos', { ...p, lines: p.lines.map((l, i) => i === +el.dataset.i ? { ...l, [el.dataset.f]: x } : l) });
};
acts['po-rm'] = (el) => { const p = po(el); app.put('pos', { ...p, lines: p.lines.filter((_, i) => i !== +el.dataset.i) }); };
acts['po-add'] = (el) => {
  const p = po(el), r = app.ov.rows.find((x) => x.item.id === document.getElementById('po-add').value);
  app.put('pos', { ...p, lines: [...p.lines, { item: r.item.id, qty: r.plan.order || r.item.pack || 1, cost: C.price(r.item, r.stock), got: 0 }] });
};
acts['po-edit'] = (el) => { const p = po(el), held = app.hold('pos', p.id); dialog({ title: 'Order details', body: html`<div class="form">${field({ label: 'Deliver to', name: 'loc', value: p.loc, options: app.places.map((l) => [l.id, l.name]) })}${field({ label: 'Expected', name: 'expected', type: 'date', value: p.expected })}${field({ label: 'Note for the supplier', name: 'note', type: 'textarea', value: p.note, wide: true, attrs: 'maxlength="500"' })}</div>`, submit(v) { app.put('pos', { ...p, ...v }, held); } }); };
acts['po-sent'] = (el) => { app.put('pos', { ...po(el), status: 'sent', sent: Date.now() }); toast('Marked as sent. It now counts as on its way.'); };
acts['po-del'] = (el) => { const p = po(el), held = app.hold('pos', p.id); confirm(`Delete ${p.no}?`, 'This draft was never sent. It cannot be brought back.', 'Delete draft', () => { app.save({ docs: [{ ...held, deleted: true }] }); go('#/orders'); }); };
acts['po-close'] = (el) => {
  const p = po(el), part = p.status === 'partial', held = app.hold('pos', p.id);
  confirm(part ? 'Close this order?' : `Cancel ${p.no}?`, part ? 'What was delivered stays in stock. The rest no longer counts as on its way.' : 'It no longer counts as on its way. Tell the supplier yourself.', part ? 'Close order' : 'Cancel order', () => { app.put('pos', { ...p, ...(part ? { status: 'received', closed: true } : { status: 'cancelled' }) }, held); }, !part);
};
acts['po-print'] = (el) => {
  const p = po(el), s = app.state.suppliers[p.supplier];
  printPage(html`<h1>Order ${p.no}</h1><div>${date(p.created)}</div><div class="two"><div><b>From</b><br>${app.ov.settings.name}<br>Deliver to: ${app.place(p.loc)}<br>${p.expected && `By: ${date(p.expected)}`}</div><div><b>To</b><br>${s?.name || ''}<br>${s?.email || ''}<br>${s?.phone || ''}</div></div>
    <table><thead><tr><th>Item</th><th>Code</th><th class="r">Quantity</th><th>Packs</th><th class="r">Cost</th><th class="r">Total</th></tr></thead><tbody>${p.lines.map((l) => { const it = app.item(l.item); return html`<tr><td>${it.name}</td><td>${it.sku || ''}</td><td class="r">${qty(l.qty, it)}</td><td>${packs(l.qty, it)}</td><td class="r">${cost(l.cost || 0)}</td><td class="r">${money(l.qty * (l.cost || 0))}</td></tr>`; })}</tbody><tfoot><tr><td colspan="5">Total without VAT</td><td class="r">${money(C.poTotal(p))}</td></tr></tfoot></table><p>${p.note}</p>`);
};
acts['po-get'] = (el) => {
  const p = po(el), held = app.hold('pos', p.id), left = p.lines.map((l, i) => ({ ...l, i, rest: C.r4(l.qty - (l.got || 0)) })).filter((l) => l.rest > 0);
  dialog({
    title: `Receive ${p.no}`, wide: true, ok: 'Put into stock',
    body: html`<div class="form" style="margin-bottom:14px">${field({ label: 'Put it in', name: 'loc', value: p.loc, options: app.places.map((l) => [l.id, l.name]) })}</div><p class="hint">Change what is different from the delivery note. Write 0 for anything that did not come.</p>
      <ul class="lines">${left.map((l) => { const it = app.item(l.item); return html`<li><div class="who"><b>${it.name}</b><small>${qty(l.rest, it)} expected${it.pack > 0 && `, ${packs(l.rest, it)}`}</small></div><div class="ins">${field({ label: `Came in (${it.unit})`, name: `q${l.i}`, type: 'num', value: l.rest })}${field({ label: `Cost per ${it.unit}`, name: `c${l.i}`, type: 'num', value: l.cost ?? '' })}${it.lots && field({ label: 'Use by', name: `e${l.i}`, type: 'date' })}${it.lots && field({ label: 'Batch', name: `b${l.i}`, attrs: 'maxlength="40"' })}</div></li>`; })}</ul>`,
    submit(v) {
      const got = left.map((l) => { const x = v[`q${l.i}`] === '' ? 0 : C.num(v[`q${l.i}`]), c = v[`c${l.i}`] === '' ? undefined : C.num(v[`c${l.i}`]); if (!(x >= 0) || (c !== undefined && !(c >= 0))) throw new Error(`Check the numbers of ${app.item(l.item).name}.`); return { line: l.i, qty: x, cost: c, exp: v[`e${l.i}`] || '', lot: v[`b${l.i}`] || '' }; });
      const r = C.receive(p, got, { ...app.ctx(), loc: v.loc }), prices = [];
      // Remember the new price for the next order.
      if (app.can('edit')) got.forEach((g) => { const it = app.item(p.lines[g.line].item); if (g.qty && g.cost && g.cost !== it.cost && app.state.items[it.id]) prices.push({ coll: 'items', id: it.id, data: { ...it, cost: g.cost } }); });
      app.save({ docs: [{ ...held, data: r.po }, ...prices], moves: r.moves });
      app.saved(r.po.status === 'received' ? 'Delivery complete and in stock.' : 'In stock. The order stays open for the rest.', r.moves[0].ref);
    },
  });
};
