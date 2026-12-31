/* A made-up café and bar with twelve weeks of history, so every screen has something to show.
   Generated from a fixed seed: the same business every time, always ending today. */
import * as C from './core.js';
import { blank } from './store.js';

const S = [
  ['roast', 'Dockside Roasters', 3, 'orders@dockside.example', 60], ['dairy', 'Meadow Dairy', 1, 'orders@meadow.example', 30],
  ['drinks', 'Harbour Drinks', 2, 'sales@harbour.example', 150], ['fresh', 'Green Lane Produce', 1, 'hello@greenlane.example', 25], ['whole', 'Cater & Co Wholesale', 4, 'desk@caterco.example', 100],
];
// id, name, category, unit, pack, pack name, cost, place, supplier, use per day, shelf life in days (0 = not tracked)
const I = [
  ['beans', 'Coffee beans, house blend', 'Coffee', 'kg', 6, 'box', 17.5, 'bar', 'roast', 1.7, 0], ['decaf', 'Coffee beans, decaf', 'Coffee', 'kg', 1, 'bag', 19.8, 'bar', 'roast', .15, 0],
  ['milk', 'Whole milk', 'Dairy', 'l', 12, 'crate', 1.05, 'bar', 'dairy', 15, 10], ['oat', 'Oat milk', 'Dairy', 'l', 6, 'case', 1.85, 'bar', 'dairy', 4.2, 60],
  ['butter', 'Butter', 'Dairy', 'kg', 5, 'box', 9.2, 'kitchen', 'dairy', .8, 40], ['cheddar', 'Cheddar slices', 'Dairy', 'kg', 1, 'pack', 8.9, 'kitchen', 'dairy', .55, 30], ['eggs', 'Eggs, free range', 'Dairy', 'pc', 180, 'tray box', .21, 'kitchen', 'dairy', 38, 24],
  ['lemon', 'Lemons', 'Produce', 'kg', 0, '', 2.1, 'bar', 'fresh', .9, 14], ['tomato', 'Tomatoes', 'Produce', 'kg', 6, 'crate', 2.6, 'kitchen', 'fresh', 2.3, 7], ['lettuce', 'Little gem lettuce', 'Produce', 'pc', 12, 'crate', .75, 'kitchen', 'fresh', 8, 6],
  ['tonic', 'Tonic water 200 ml', 'Soft drinks', 'bottle', 24, 'case', .62, 'store', 'drinks', 21, 0], ['cola', 'Cola 330 ml', 'Soft drinks', 'bottle', 24, 'case', .7, 'store', 'drinks', 18, 0], ['water', 'Sparkling water 330 ml', 'Soft drinks', 'bottle', 24, 'case', .45, 'store', 'drinks', 20, 0],
  ['gin', 'London dry gin 700 ml', 'Spirits', 'bottle', 6, 'case', 14.9, 'bar', 'drinks', .95, 0], ['vodka', 'Vodka 700 ml', 'Spirits', 'bottle', 6, 'case', 11.2, 'bar', 'drinks', .45, 0], ['aperitivo', 'Orange aperitivo 700 ml', 'Spirits', 'bottle', 6, 'case', 12.8, 'bar', 'drinks', .7, 0], ['mezcal', 'Mezcal 700 ml', 'Spirits', 'bottle', 6, 'case', 31, 'bar', 'drinks', .02, 0],
  ['prosecco', 'Prosecco 750 ml', 'Wine and beer', 'bottle', 6, 'case', 6.4, 'store', 'drinks', 2.3, 0], ['red', 'House red 750 ml', 'Wine and beer', 'bottle', 6, 'case', 4.9, 'store', 'drinks', 1.9, 0], ['lager', 'Lager 330 ml', 'Wine and beer', 'bottle', 24, 'case', .95, 'store', 'drinks', 16, 0],
  ['buns', 'Burger buns', 'Kitchen', 'pc', 48, 'box', .38, 'kitchen', 'whole', 22, 0], ['patty', 'Beef patties', 'Kitchen', 'pc', 40, 'box', 1.65, 'kitchen', 'whole', 21, 12], ['fries', 'Fries, frozen', 'Kitchen', 'kg', 10, 'case', 1.9, 'kitchen', 'whole', 5.8, 0],
  ['cups', 'Takeaway cups 240 ml', 'Supplies', 'pc', 1000, 'box', .07, 'store', 'whole', 84, 0], ['napkins', 'Napkins', 'Supplies', 'pc', 2000, 'box', .012, 'store', 'whole', 230, 0], ['soap', 'Dish soap', 'Supplies', 'l', 5, 'can', 2.3, 'store', 'whole', .4, 0],
];
const R = [
  ['flat', 'Flat white', 3.4, 1, { beans: .018, milk: .16 }], ['oatlatte', 'Oat latte', 3.9, 1, { beans: .018, oat: .22 }], ['gt', 'Gin and tonic', 8.5, 1, { gin: .0714, tonic: 1, lemon: .02 }],
  ['spritz', 'Aperitivo spritz', 7.9, 1, { aperitivo: .0857, prosecco: .12, water: .2 }], ['redglass', 'Glass of house red', 4.8, 1, { red: .2 }],
  ['burger', 'Cheeseburger and fries', 12.9, 1, { buns: 1, patty: 1, cheddar: .025, tomato: .05, lettuce: .3, fries: .22 }], ['omelette', 'Omelette', 7.5, 1, { eggs: 3, butter: .015, cheddar: .02 }], ['mayo', 'Lemon mayonnaise, 1 kg batch', 0, 20, { eggs: 6, lemon: .15 }],
];

export function demo(now = Date.now()) {
  let seed = 20261; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const s = blank(), DAYS = 84, by = ['Nora', 'Emil', 'Zita'];
  s.settings = { ...C.DEFAULTS, name: 'Harbour Café', currency: 'EUR' };
  [['bar', 'Bar'], ['kitchen', 'Kitchen'], ['store', 'Storeroom']].forEach(([id, name]) => { s.locations['loc-' + id] = { id: 'loc-' + id, name }; });
  S.forEach(([id, name, lead, email, min]) => { s.suppliers['sup-' + id] = { id: 'sup-' + id, name, email, phone: '', lead, minOrder: min, note: '' }; });
  I.forEach(([id, name, cat, unit, pack, packName, cost, home, sup, , life], n) => {
    s.items['it-' + id] = { id: 'it-' + id, sku: 'HC-' + String(101 + n), name, cat, unit, pack: pack || null, packName, cost, home: 'loc-' + home, supplier: 'sup-' + sup, barcode: '59900001' + String(1010 + n * 7), lots: life > 0, whole: ['pc', 'bottle'].includes(unit) };
  });
  s.items['it-napkins'].min = 1500; s.items['it-mezcal'].min = 2; s.items['it-mezcal'].max = 6;
  R.forEach(([id, name, price, yld, lines]) => { s.recipes['rec-' + id] = { id: 'rec-' + id, name, price, yield: yld, lines: Object.entries(lines).map(([i, qty]) => ({ item: 'it-' + i, qty })) }; });

  const at = (ago, h) => { const d = new Date(C.addDays(now, -ago)); d.setHours(h, Math.floor(rnd() * 50), 0, 0); return Math.min(d.getTime(), now - 60000); };
  const day = (ago) => C.dayKey(C.addDays(now, -ago)), later = (ago, n) => C.dayKey(C.addDays(now, n - ago));
  let proj = new Map(), seq = 0;
  // Sums are kept up to date by hand here: recalculating everything for each of 2,000 steps would be slow.
  const live = {}; I.forEach(([id]) => { live[id] = []; });
  const has = (id) => C.r4(live[id].reduce((a, l) => a + l.qty, 0));
  const put = (o) => { s.moves.push({ id: 'd' + String(++seq).padStart(5, '0'), lot: '', reason: '', note: '', exp: '', ...o }); };
  const arrive = (it, qty, ts, x) => { const exp = it[10] ? C.dayKey(C.addDays(ts, it[10])) : ''; live[it[0]].push({ exp, qty }); put({ ts, type: 'receive', item: 'it-' + it[0], loc: 'loc-' + it[7], qty, cost: C.r4(it[6] * (.97 + rnd() * .07)), exp, by: by[seq % 3], ...x }); };
  const take = (it, qty, type, ts, x) => {
    let left = C.r4(Math.min(qty, has(it[0])));
    for (const l of [...live[it[0]]]) { if (left <= 0) break; const q = C.r4(Math.min(left, l.qty)); l.qty = C.r4(l.qty - q); left = C.r4(left - q);
      put({ ts, type, item: 'it-' + it[0], loc: 'loc-' + it[7], qty: -q, cost: it[6], exp: l.exp, by: by[seq % 3], ...x }); }
    live[it[0]] = live[it[0]].filter((l) => l.qty > 0);
  };
  for (const it of I) { const q = Math.max(it[4] || 1, Math.ceil(it[9] * 9)); arrive(it, q, at(DAYS, 8), { type: 'opening', ref: 'open', note: 'Opening stock', cost: it[6] }); }
  const due = []; let po = 0;
  const HOLD = { gin: 9, cola: 6, fries: 7, tomato: 3, cups: 9, oat: 6 };      // these were forgotten lately, so there is something to order
  for (let ago = DAYS - 1; ago >= 0; ago--) {
    for (const o of due.filter((x) => x.ago === ago)) {
      const id = 'po-demo' + o.n, no = `PO-${day(o.made).slice(2, 7).replace('-', '')}-${String(o.n).padStart(3, '0')}`, ts = at(ago, 9);
      o.lines.forEach(({ it, qty }, line) => arrive(it, qty, ts, { ref: 'r-' + id, note: no, ...(o.made < 30 ? { po: id, line } : {}) }));
      if (o.made < 30) s.pos[id] = { id, no, supplier: 'sup-' + o.sup, loc: 'loc-' + o.lines[0].it[7], status: 'received', created: at(o.made, 16), sent: at(o.made, 16), expected: day(ago), note: '', by: 'Nora', lines: o.lines.map(({ it, qty }) => ({ item: 'it-' + it[0], qty, cost: it[6], got: qty })) };
    }
    const wd = new Date(C.addDays(now, -ago)).getDay(), busy = [1.05, .75, .8, .9, 1, 1.35, 1.4][wd];
    for (const it of I) {
      let q = it[9] * busy * (.75 + rnd() * .5) * (ago === 0 ? .4 : 1);
      if (it[9] < 1) q = rnd() < .6 ? q / .6 : 0;
      q = ['pc', 'bottle'].includes(it[3]) && it[9] >= 1 ? Math.round(q) : Math.round(q * 100) / 100;
      const kitchen = it[7] === 'kitchen' || it[2] === 'Supplies';
      if (q) take(it, q, kitchen ? 'use' : 'sale', at(ago, ago ? 21 : 11), { ref: `${kitchen ? 'use' : 'sale'}-${ago}` });
      const old = live[it[0]].filter((l) => l.exp && l.exp < day(ago)).reduce((a, l) => a + l.qty, 0);
      if (old && ago > 1) take(it, old, 'waste', at(ago, 22), { reason: 'Expired', ref: `w-${ago}-${it[0]}` });
      else if (rnd() < .035 && it[9] > 1) take(it, Math.max(.2, ['pc', 'bottle'].includes(it[3]) ? Math.ceil(it[9] * .12) : C.r4(Math.round(it[9] * 12) / 100)), 'waste', at(ago, 20), { reason: ['Broken', 'Spoiled', 'Over-prepared', 'Staff meal'][Math.floor(rnd() * 4)], ref: `w-${ago}-${it[0]}` });
    }
    for (const [sup, , lead] of S) {
      const lines = [];
      for (const it of I) if (it[8] === sup && !(HOLD[it[0]] >= ago)) {
        const inc = due.filter((x) => x.ago < ago).flatMap((x) => x.lines).filter((l) => l.it === it).reduce((a, l) => a + l.qty, 0);
        if (has(it[0]) + inc > it[9] * (lead + 2.5)) continue;
        const pack = it[4] || 1; lines.push({ it, qty: Math.max(1, Math.ceil((it[9] * (lead + (it[10] && it[10] < 15 ? 5 : 9)) - has(it[0]) - inc) / pack)) * pack });
      }
      if (lines.length && ago > lead) due.push({ ago: ago - lead, made: ago, sup, lines, n: ++po });
    }
  }
  // Open work: one order arriving tomorrow, one late with half of it delivered, and last week's stock count.
  const open = (n, sup, made, exp, rows, status) => { const id = 'po-demo' + n; s.pos[id] = { id, no: `PO-${day(made).slice(2, 7).replace('-', '')}-${String(n).padStart(3, '0')}`, supplier: 'sup-' + sup, loc: 'loc-' + rows[0][3], status, created: at(made, 15), sent: at(made, 15), expected: later(0, exp), note: '', by: 'Nora', lines: rows.map(([i, qty, got]) => ({ item: 'it-' + i, qty, cost: I.find((x) => x[0] === i)[6], got })) }; return s.pos[id]; };
  open(++po, 'drinks', 1, 1, [['cola', 96, 0, 'store'], ['red', 12, 0]], 'sent');
  const half = open(++po, 'whole', 6, -2, [['soap', 10, 10, 'store'], ['cups', 1000, 0]], 'partial');
  arrive(I.find((x) => x[0] === 'soap'), 10, at(2, 10), { po: half.id, line: 0, ref: 'r-' + half.id, note: half.no });
  proj = C.project(s.moves);
  const cnt = { id: 'cnt-demo', no: `SC-${day(1).slice(2, 7).replace('-', '')}-001`, loc: 'loc-bar', cat: '', status: 'open', created: at(1, 23), by: 'Emil' };
  cnt.lines = C.countLines(s, proj, 'loc-bar').map((l, n) => { const book = C.bookQty(proj, s.items, 'loc-bar', l); return { ...l, book, counted: n % 5 === 2 ? C.r4(Math.max(0, book - (s.items[l.item].whole ? 1 : .3))) : book }; });
  const done = C.postCount(cnt, { proj, items: s.items, by: 'Emil', ts: at(1, 23) });
  s.counts[cnt.id] = done.count; s.moves.push(...done.moves);
  return s;
}
