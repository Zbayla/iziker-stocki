import * as C from '../core.js';
import * as csv from '../csv.js';
import { html, raw, icon, q, qty, money, pct, field, dialog, confirm, empty, toast, plural, pickFile, badge } from '../ui.js';
import { app, acts } from '../ctx.js';

const list = () => Object.values(app.state.recipes).sort((a, b) => a.name.localeCompare(b.name));
export default {
  title: 'Recipes',
  render() {
    const edit = app.can('edit'), rs = list(), add = edit && html`<button type="button" class="btn main" data-act="rec-edit">${icon('plus')}Add recipe</button>`;
    if (!rs.length) return empty('recipes', 'What goes into what you sell', 'Write down the ingredients of a dish, drink or product. Then a sale takes them out of stock by itself, and you see what it really costs.', add);
    return html`<div class="bar-t"><span class="mu">Prices and costs without VAT.</span><span class="sp"></span>${app.can('move') && html`<button type="button" class="btn" data-act="rec-sell">${icon('sale')}Record sales</button>`}${add}</div>
      <div class="tw"><table class="fit"><thead><tr><th scope="col">Recipe</th><th scope="col" class="o">Ingredients</th><th scope="col" class="r">Cost</th><th scope="col" class="r">Price</th><th scope="col" class="r">Margin</th><th scope="col" class="o">Can make now</th></tr></thead><tbody>${rs.map((r) => { const c = C.recipeCost(r, app.ov.proj, app.state.items), can = Math.floor(C.r4(Math.min(...r.lines.map((l) => l.qty > 0 ? Math.max(0, C.stockOf(app.ov.proj, l.item).total) / l.qty : Infinity)) * (r.yield || 1)));
        return html`<tr><td>${edit ? html`<button type="button" class="nm" style="text-align:left" data-act="rec-edit" data-id="${r.id}">${r.name}</button>` : html`<b>${r.name}</b>`}${r.yield > 1 && html`<small>Makes ${r.yield}</small>`}</td><td class="o"><small>${r.lines.map((l) => app.item(l.item).name).join(', ')}</small></td><td class="r">${money(c.cost)}</td><td class="r">${r.price ? money(r.price) : '–'}</td><td class="r">${c.margin == null ? '–' : c.margin < .6 ? badge('low', 'down', pct(c.margin)) : pct(c.margin)}</td><td class="o">${can ? q(can) : badge('bad', 'x', 'None')}</td></tr>`; })}</tbody></table></div>`;
  },
};
acts['rec-edit'] = (el) => {
  const r = app.state.recipes[el.dataset.id] || { lines: [{}, {}, {}], yield: 1 }, isNew = !r.id, held = app.hold('recipes', r.id);
  const opts = [['', 'Choose an item'], ...app.ov.rows.map((x) => [x.item.id, `${x.item.name} (${x.item.unit})`])];
  const row = (l = {}) => html`<li style="grid-template-columns:1fr 110px auto;padding:8px 10px;align-items:center"><select name="i" aria-label="Ingredient">${opts.map(([k, t]) => html`<option value="${k}" ${raw(k === (l.item || '') ? 'selected' : '')}>${t}</option>`)}</select><input name="q" inputmode="decimal" aria-label="Amount" placeholder="Amount" value="${l.qty ?? ''}"><button type="button" class="icb" data-rm aria-label="Remove ingredient">${icon('x')}</button></li>`;
  dialog({ title: isNew ? 'Add a recipe' : 'Edit recipe', wide: true, ok: isNew ? 'Add recipe' : 'Save', extra: !isNew && html`<button type="button" class="btn quiet" data-del>Delete</button>`,
    body: html`<div class="form">${field({ label: 'Name', name: 'name', value: r.name, required: true, wide: true, attrs: 'maxlength="120"', hint: 'Use the same name as in your till or in Restobar, so imported sales find it.' })}${field({ label: 'Selling price', name: 'price', type: 'num', value: r.price || '', suffix: app.ov.settings.currency })}${field({ label: 'Makes', name: 'yield', type: 'num', value: r.yield, suffix: 'pcs', hint: 'Portions from the amounts below.' })}</div><h3 style="margin-top:20px">Ingredients</h3><ul class="lines" id="rl">${r.lines.map(row)}</ul><button type="button" class="btn sm" data-more>${icon('plus')}Another ingredient</button>`,
    ready(d) {
      d.addEventListener('click', (e) => {
        if (e.target.closest('[data-more]')) { d.querySelector('#rl').insertAdjacentHTML('beforeend', String(row())); d.querySelector('#rl li:last-child select').focus(); }
        if (e.target.closest('[data-rm]')) e.target.closest('li').remove();
        if (e.target.closest('[data-del]')) { d.close(); confirm(`Delete ${r.name}?`, 'Past sales stay as they are.', 'Delete', () => { app.save({ docs: [{ ...held, deleted: true }] }); }); }
      });
    },
    submit(v, form) {
      const lines = [...form.querySelectorAll('#rl li')].map((li) => ({ item: li.querySelector('select').value, qty: C.num(li.querySelector('input').value), raw: li.querySelector('input').value })).filter((l) => l.item || l.raw);
      if (!lines.length) throw new Error('Add at least one ingredient.');
      lines.forEach((l) => { if (!l.item) throw new Error('Choose an item for every amount.'); if (!(l.qty > 0)) throw new Error(`Enter how much ${app.item(l.item).name} goes in.`); });
      const price = v.price === '' ? 0 : C.num(v.price), y = C.num(v.yield);
      if (!(price >= 0)) throw new Error('Check the price.'); if (!(y > 0)) throw new Error('“Makes” must be above zero.');
      app.put('recipes', { ...r, id: r.id || C.uid('rec-'), name: v.name, price, yield: y, lines: lines.map(({ item, qty: x }) => ({ item, qty: x })) }, held); toast('Saved.');
    } });
};
/** Splits ingredients over the places they are in: first the usual place, then wherever there is more. */
function sell(sold, ref) {
  const need = C.explode(sold, app.state.recipes), moves = [], short = [];
  // After an undo the same file may come in again, under a new number.
  const before = (list) => new Set(list.filter((m) => m.ref === ref || m.ref.startsWith(`${ref}.`)).map((m) => m.ref)).size;
  if (before(C.effective(app.state.moves))) throw new Error('This file was already imported.');
  if (before(app.state.moves)) ref += `.${before(app.state.moves) + 1}`;
  const by = {};
  for (const n of need) {
    const it = app.item(n.item), s = C.stockOf(app.ov.proj, n.item); let left = n.qty;
    const locs = Object.entries(s.byLoc).filter(([, x]) => x > 0).sort((a, b) => (b[0] === it.home) - (a[0] === it.home) || b[1] - a[1]);
    for (const [loc, x] of locs) { if (left <= 0) break; const t = C.r4(Math.min(left, x)); (by[loc] ||= []).push({ item: n.item, qty: t }); left = C.r4(left - t); }
    if (left > 0) { short.push(`${it.name} (${qty(left, it)})`); (by[it.home || app.places[0].id] ||= []).push({ item: n.item, qty: left }); }
  }
  if (short.length && !app.ov.settings.allowNegative) throw new Error(`Not enough in stock: ${short.join(', ')}. Record the missing delivery first, or allow stock below zero under Settings.`);
  const note = sold.length <= 3 ? sold.map((s) => `${q(s.qty)} × ${app.state.recipes[s.recipe].name}`).join(', ') : `${plural(sold.length, 'product')} sold`;
  Object.entries(by).forEach(([loc, lines], i) => { moves.push(...C.record({ type: 'sale', loc, lines, note, by: app.by, ref }, { ...app.ctx(), allowNegative: true }).map((m) => ({ ...m, id: `${m.id}-${i}` }))); });
  app.save({ moves }); app.saved(`Sales saved. ${plural(need.length, 'item')} taken out of stock.`, ref);
}
/** The same file always gets the same name, so importing it twice is noticed. */
async function fileRef(text) { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)); return `sales-${[...new Uint8Array(h)].slice(0, 10).map((b) => b.toString(16).padStart(2, '0')).join('')}`; }
acts['rec-sell'] = () => {
  let ref = C.uid('s'), file = false;
  dialog({ title: 'Record sales', ok: 'Take out of stock',
    body: html`<p class="hint">Type how many you sold, or import a list with the columns <b>name</b> and <b>qty</b> from Restobar or your till.</p><p><button type="button" class="btn sm" data-file>${icon('file')}Import a CSV file</button></p><p class="hint" id="s-note" role="status"></p><ul class="cl">${list().map((r) => html`<li><label for="s-${r.id}">${r.name}</label><input id="s-${r.id}" name="${r.id}" inputmode="decimal" autocomplete="off"></li>`)}</ul>`,
    ready(d, form) {
      d.querySelector('[data-file]').addEventListener('click', async () => {
        const text = await pickFile('.csv,text/csv'); if (!text) return;
        const rows = csv.parse(text), miss = [], sold = (x) => x.qty ?? x.quantity ?? x.sold, mark = C.decimalMark(rows.map(sold)), odd = []; let hit = 0; const sum = {};
        rows.forEach((x) => { const name = x.name ?? x.item ?? x.product ?? '', n = C.numIn(sold(x), mark), r = list().find((y) => y.name.toLowerCase() === name.toLowerCase()); if (r && n > 0) { sum[r.id] = (sum[r.id] || 0) + n; hit++; } else if (r) { if (n !== 0) odd.push(`${r.name} “${sold(x) ?? ''}”`); } else if (name) miss.push(name); });
        Object.entries(sum).forEach(([id, n]) => { form.elements[id].value = C.r4(n); }); ref = await fileRef(text); file = hit > 0;
        d.querySelector('#s-note').textContent = `${plural(hit, 'line')} read.${miss.length ? ` No recipe for: ${[...new Set(miss)].slice(0, 6).join(', ')}${miss.length > 6 ? '…' : ''}.` : ''}${odd.length ? ` Number not clear, type it yourself: ${odd.slice(0, 6).join(', ')}.` : ''}`;
      });
    },
    submit(v) {
      const sold = Object.entries(v).filter(([, x]) => x !== '').map(([recipe, x]) => { const n = C.num(x); if (!(n >= 0)) throw new Error(`Check the number for ${app.state.recipes[recipe].name}.`); return { recipe, qty: n }; }).filter((s) => s.qty);
      if (!sold.length) throw new Error('Enter at least one number.');
      sell(sold, file ? ref : C.uid('s'));
    } });
};
