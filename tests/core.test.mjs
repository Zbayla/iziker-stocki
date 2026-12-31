import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../site/js/core.js';
import * as csv from '../site/js/csv.js';
import * as bar from '../site/js/code128.js';

const NOW = new Date(2026, 5, 15, 12).getTime(), D = 864e5;
const items = {
  gin: { id: 'gin', name: 'Gin', unit: 'bottle', pack: 6 },
  milk: { id: 'milk', name: 'Milk', unit: 'l', lots: true },
};
const ctx = (moves, o = {}) => ({ proj: C.project(moves), items, ...o });
const rec = (e, moves = [], o) => C.record({ ts: NOW, loc: 'bar', by: 'me', ...e }, ctx(moves, o));
const stocked = () => rec({ type: 'receive', lines: [{ item: 'gin', qty: 10, cost: 12 }] });

test('stock is the sum of movements, with a weighted average cost', () => {
  let m = stocked();
  m = [...m, ...rec({ type: 'receive', ts: NOW + 1, lines: [{ item: 'gin', qty: 10, cost: 18 }] }, m)];
  const s = C.stockOf(C.project(m), 'gin');
  assert.equal(s.total, 20); assert.equal(s.avg, 15); assert.equal(s.value, 300);
});
test('using stock keeps the average cost and stores the cost on the movement', () => {
  const m = stocked(), u = rec({ type: 'use', ts: NOW + 1, lines: [{ item: 'gin', qty: 4 }] }, m);
  assert.equal(u[0].qty, -4); assert.equal(u[0].cost, 12);
  assert.equal(C.stockOf(C.project([...m, ...u]), 'gin').avg, 12);
});
test('order of arrival does not matter: sorted by time', () => {
  const a = stocked(), b = rec({ type: 'use', ts: NOW + 5, lines: [{ item: 'gin', qty: 3 }] }, a);
  assert.deepEqual(C.project([...b, ...a]).get('gin').total, 7);
});
test('no floating point dust', () => {
  let m = rec({ type: 'receive', lines: [{ item: 'milk', qty: .3, exp: '2026-06-20' }] });
  for (let i = 0; i < 3; i++) m = [...m, ...rec({ type: 'use', ts: NOW + i + 1, lines: [{ item: 'milk', qty: .1 }] }, m)];
  const s = C.project(m).get('milk'); assert.equal(s.total, 0); assert.equal(s.lots.size, 0);
});
test('cannot take more than there is, also split over two lines', () => {
  const m = stocked();
  assert.throws(() => rec({ type: 'use', lines: [{ item: 'gin', qty: 11 }] }, m), /Gin: only 10/);
  assert.throws(() => rec({ type: 'waste', lines: [{ item: 'gin', qty: 6 }, { item: 'gin', qty: 6 }] }, m), /only 10/);
  assert.equal(rec({ type: 'use', lines: [{ item: 'gin', qty: 11 }] }, m, { allowNegative: true }).reduce((a, x) => a + x.qty, 0), -11);
});
test('bad input is refused with a readable message', () => {
  assert.throws(() => rec({ type: 'use', lines: [] }), /at least one/);
  assert.throws(() => rec({ type: 'receive', lines: [{ item: 'gin', qty: -1 }] }), /above zero/);
  assert.throws(() => rec({ type: 'receive', lines: [{ item: 'gin', qty: NaN }, { item: 'gin', qty: 2 }] }), /at least one|Check/);
  assert.throws(() => rec({ type: 'transfer', to: 'bar', lines: [{ item: 'gin', qty: 1 }] }), /different places/);
});
test('first expired, first out; two lines do not take the same batch twice', () => {
  const m = rec({ type: 'receive', lines: [{ item: 'milk', qty: 5, exp: '2026-07-01' }, { item: 'milk', qty: 2, exp: '2026-06-18' }] });
  const u = rec({ type: 'use', ts: NOW + 1, lines: [{ item: 'milk', qty: 1 }, { item: 'milk', qty: 3 }] }, m);
  assert.deepEqual(u.map((x) => [x.exp, x.qty]), [['2026-06-18', -1], ['2026-06-18', -1], ['2026-07-01', -2]]);
});
test('a transfer moves stock and batches, and leaves the total and value alone', () => {
  const m = rec({ type: 'receive', lines: [{ item: 'milk', qty: 5, cost: 1, exp: '2026-07-01' }] });
  const s = C.project([...m, ...rec({ type: 'transfer', to: 'store', ts: NOW + 1, lines: [{ item: 'milk', qty: 2 }] }, m)]).get('milk');
  assert.equal(s.total, 5); assert.equal(s.value, 5); assert.deepEqual(s.byLoc, { bar: 3, store: 2 });
  assert.equal(s.lots.get('store||2026-07-01').qty, 2);
});
test('undo restores stock and average cost, once', () => {
  const a = stocked(), b = rec({ type: 'receive', ts: NOW + 1, lines: [{ item: 'gin', qty: 10, cost: 99 }] }, a);
  const r = C.undo(b, [...a, ...b], { ts: NOW + 2 }), all = [...a, ...b, ...r], s = C.project(all).get('gin');
  assert.equal(s.total, 10); assert.ok(Math.abs(s.avg - 12) < 1e-9);
  assert.throws(() => C.undo(b, all), /already undone/);
  assert.equal(C.effective(all).length, 1);
});
test('demand ignores today, waste, undone movements and days before the item existed', () => {
  const m = [{ id: 'o', ts: NOW - 10 * D, type: 'opening', item: 'gin', loc: 'bar', qty: 100, cost: 1 }];
  for (let i = 1; i <= 9; i++) m.push({ id: 'u' + i, ts: NOW - i * D, type: 'use', item: 'gin', loc: 'bar', qty: -2 });
  m.push({ id: 'w', ts: NOW - D, type: 'waste', item: 'gin', loc: 'bar', qty: -50 }, { id: 't', ts: NOW, type: 'use', item: 'gin', loc: 'bar', qty: -9 });
  const d = C.demand(m, 56, NOW).get('gin');
  assert.equal(d.n, 10); assert.ok(Math.abs(d.mean - 1.8) < 1e-9);
});
test('reorder: calculated point, incoming stock counted, whole packs', () => {
  const dem = { mean: 2, sd: 0 }, p = (total, incoming = 0, it = items.gin) => C.plan(it, { stock: { total }, dem, supplier: { lead: 5 }, incoming });
  assert.equal(p(11).order, 0);
  assert.equal(p(10).point, 10); assert.equal(p(10).order, 18);          // up to 24: 14 needed, 3 packs of 6
  assert.equal(p(5, 12).order, 0);                                       // already on its way
  assert.equal(p(5, 12).status, 'low'); assert.equal(p(0).status, 'out'); assert.equal(p(-1).status, 'negative');
});
test('manual minimum wins and always suggests something at the minimum', () => {
  const p = C.plan({ min: 4 }, { stock: { total: 4 } });
  assert.equal(p.point, 4); assert.equal(p.order, 1); assert.equal(p.auto, false);
  assert.equal(C.plan({ min: 4, max: 10 }, { stock: { total: 3 } }).order, 7);
  assert.equal(C.plan({}, { stock: { total: 0 } }).order, 0);
});
test('variable demand raises the safety stock by the service level', () => {
  const at = (service) => C.plan({}, { stock: { total: 0 }, dem: { mean: 1, sd: 1 }, supplier: { lead: 4 }, settings: { service, review: 7 } }).safety;
  assert.ok(Math.abs(at(95) - 3.3) < 1e-9); assert.ok(at(99) > at(95));
});
const PO = () => ({ id: 'p1', no: 'PO-1', status: 'sent', loc: 'bar', lines: [{ item: 'gin', qty: 12, cost: 10 }, { item: 'milk', qty: 5, cost: 1 }] });
test('partial delivery, then the rest, then undo', () => {
  const a = C.receive(PO(), [{ line: 0, qty: 6 }], { ...ctx([]), ts: NOW });
  assert.equal(a.po.status, 'partial'); assert.equal(C.onOrder({ a: a.po }).gin, 6);
  const b = C.receive(a.po, [{ line: 0, qty: 6, cost: 11 }, { line: 1, qty: 5, exp: '2026-06-30' }], { ...ctx(a.moves), ts: NOW + 1 });
  assert.equal(b.po.status, 'received'); assert.equal(C.project([...a.moves, ...b.moves]).get('gin').avg, 10.5);
  const back = C.unreceive(b.po, C.undo(b.moves, [...a.moves, ...b.moves]));
  assert.equal(back.status, 'partial'); assert.equal(back.lines[0].got, 6); assert.equal(back.lines[1].got, 0);
});
test('delivery needs a sent order, and a batch where batches are tracked', () => {
  assert.throws(() => C.receive({ ...PO(), status: 'draft' }, [{ line: 0, qty: 1 }], ctx([])), /was sent/);
  assert.throws(() => C.receive(PO(), [{ line: 1, qty: 1 }], ctx([])), /expiry date/);
});
test('order numbers count up within the month', () => {
  assert.equal(C.nextNo('PO', {}, NOW), 'PO-2606-001');
  assert.equal(C.nextNo('PO', { a: { no: 'PO-2606-009' }, b: { no: 'PO-2605-050' } }, NOW), 'PO-2606-010');
});
test('count: sales made after counting a line are not a difference', () => {
  const m = stocked();
  const count = { id: 'k', no: 'C-1', loc: 'bar', status: 'open', lines: [{ item: 'gin', lot: '', exp: '', counted: 9, book: 10 }] };
  const sold = rec({ type: 'sale', ts: NOW + 1, lines: [{ item: 'gin', qty: 2 }] }, m), all = [...m, ...sold];
  const r = C.postCount(count, { ...ctx(all), ts: NOW + 2 });
  assert.equal(r.moves.length, 1); assert.equal(r.moves[0].qty, -1);
  assert.equal(C.project([...all, ...r.moves]).get('gin').total, 7);
  assert.throws(() => C.postCount(r.count, ctx(all)), /already finished/);
});
test('count works per batch', () => {
  const m = rec({ type: 'receive', lines: [{ item: 'milk', qty: 5, exp: '2026-07-01' }, { item: 'milk', qty: 2, exp: '2026-06-18' }] });
  const proj = C.project(m), lines = C.countLines({ items }, proj, 'bar');
  assert.deepEqual(lines.map((l) => l.exp), ['2026-06-18', '2026-07-01']);
  assert.equal(C.bookQty(proj, items, 'bar', lines[1]), 5);
});
test('recipes: cost, margin and what a sale takes out of stock', () => {
  const recipes = { gt: { yield: 1, price: 6, lines: [{ item: 'gin', qty: .05 }] }, jug: { yield: 4, lines: [{ item: 'gin', qty: .4 }] } };
  const c = C.recipeCost(recipes.gt, C.project(stocked()), items);
  assert.ok(Math.abs(c.cost - .6) < 1e-9); assert.ok(Math.abs(c.margin - .9) < 1e-9);
  assert.deepEqual(C.explode([{ recipe: 'gt', qty: 10 }, { recipe: 'jug', qty: 2 }], recipes), [{ item: 'gin', qty: .7 }]);
});
test('expiring batches, soonest first', () => {
  const m = rec({ type: 'receive', lines: [{ item: 'milk', qty: 1, exp: '2026-06-14' }, { item: 'milk', qty: 1, exp: '2026-06-17' }, { item: 'milk', qty: 1, exp: '2026-08-01' }] });
  assert.deepEqual(C.expiring(C.project(m), items, 7, NOW).map((x) => x.left), [-1, 2]);
});
test('history ends at the current stock', () => {
  const m = [{ id: '1', ts: NOW - 90 * D, type: 'opening', item: 'gin', loc: 'bar', qty: 5 }, { id: '2', ts: NOW - 2 * D, type: 'use', item: 'gin', loc: 'bar', qty: -2 }];
  const h = C.history(m, 'gin', 10, NOW); assert.equal(h.length, 10); assert.equal(h[0].qty, 5); assert.equal(h[9].qty, 3);
});
test('ABC sorts by value used', () => {
  const rows = [['a', 80], ['b', 15], ['c', 5]].map(([id]) => ({ item: { id }, stock: { avg: 1 } }));
  const dem = new Map([['a', 85], ['b', 12], ['c', 3]].map(([k, v]) => [k, { n: 10, mean: v / 10, days: [] }]));
  assert.deepEqual(C.classify({ rows, dem }).map((r) => r.abc), ['A', 'B', 'C']);
});
test('numbers the way people type them', () => {
  for (const [s, v] of [['1,5', 1.5], ['1.5', 1.5], ['1 200,50', 1200.5], ['1,200.50', 1200.5], ['1.200,50', 1200.5], ['.5', .5]]) assert.equal(C.num(s), v, s);
  for (const s of ['', 'abc', '1-2', '1e5']) assert.ok(Number.isNaN(C.num(s)), s);
});
test('roles', () => {
  assert.ok(C.can('staff', 'move')); assert.ok(!C.can('staff', 'edit')); assert.ok(!C.can('viewer', 'move')); assert.ok(!C.can(undefined, 'view')); assert.ok(!C.can('manager', 'team'));
});
test('CSV: separators, quotes, round trip, and no formulas for Excel', () => {
  assert.deepEqual(csv.parse('\uFEFFName;Qty\r\n"A ""b""; c";1,5\r\n'), [{ name: 'A "b"; c', qty: '1,5' }]);
  const out = csv.stringify([['name', (r) => r.n], ['qty', (r) => r.q]], [{ n: '=cmd()', q: -2 }, { n: 'x, y', q: 1 }]);
  assert.ok(out.includes("'=cmd()")); assert.ok(out.includes(',-2')); assert.equal(csv.parse(out)[1].name, 'x, y');
});
test('Code 128 table is sound and the check digit is right', () => {
  assert.equal(bar.widths.length, 107); assert.equal(new Set(bar.widths).size, 107);
  bar.widths.slice(0, 106).forEach((w, i) => assert.equal([...w].reduce((a, b) => a + +b, 0), 11, 'code ' + i));
  assert.deepEqual(bar.codes('PJJ123C').slice(-2), [55, 106]);
  assert.throws(() => bar.svg('ő'));
});

/* ---------- found in review ---------- */
test('undoing a wrong delivery after some was used leaves the right average cost', () => {
  const a = stocked(), b = rec({ type: 'receive', ts: NOW + 1, lines: [{ item: 'gin', qty: 10, cost: 99 }] }, a);
  const c = rec({ type: 'use', ts: NOW + 2, lines: [{ item: 'gin', qty: 5 }] }, [...a, ...b]), r = C.undo(b, [...a, ...b, ...c], { ts: NOW + 3 });
  const s = C.project([...a, ...b, ...c, ...r]).get('gin'); assert.equal(s.total, 5); assert.equal(s.avg, 12); assert.equal(s.value, 60);
});
test('an unknown price is not a free item', () => {
  const a = rec({ type: 'opening', lines: [{ item: 'gin', qty: 4 }] }); assert.equal(a[0].cost, null);
  const s = C.project([...a, ...rec({ type: 'receive', ts: NOW + 1, lines: [{ item: 'gin', qty: 6, cost: 15 }] }, a)]).get('gin'); assert.equal(s.avg, 15);
  assert.equal(C.price({ cost: 0 }, s), 15); assert.equal(C.price({ cost: null }, null), null); assert.equal(C.price({ cost: 9 }, s), 9);
});
test('files: a thousands mark is understood from the rest of the file, or asked about', () => {
  assert.equal(C.decimalMark(['3.5', '1,200']), '.'); assert.equal(C.decimalMark(['3,5']), ','); assert.equal(C.decimalMark(['1,200', '7']), ''); assert.equal(C.decimalMark(['1.5', '1,5']), '');
  assert.equal(C.decimalMark(['1,200.50']), '.'); assert.equal(C.decimalMark(['1,200,300']), '.'); assert.equal(C.decimalMark(['0.125']), '.');
  assert.equal(C.numIn('1,200', '.'), 1200); assert.equal(C.numIn('1,200', ','), 1.2); assert.ok(Number.isNaN(C.numIn('1,200', ''))); assert.equal(C.numIn('12,5', ''), 12.5);
});
