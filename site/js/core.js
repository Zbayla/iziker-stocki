/* Stocki stock engine. Pure functions: no DOM, no storage, no network.
   Stock is never stored as a number. It is the sum of movements, and movements are never edited:
   a mistake is undone by a second movement that cancels the first. */

export const TYPES = {
  opening:  { label: 'Opening stock', sign: 1 },
  receive:  { label: 'Received', sign: 1 },
  use:      { label: 'Used', sign: -1 },
  sale:     { label: 'Sold', sign: -1 },
  waste:    { label: 'Waste', sign: -1 },
  transfer: { label: 'Transfer', sign: 0 },
  return:   { label: 'Returned to supplier', sign: -1 },
  adjust:   { label: 'Correction', sign: 0 },
  count:    { label: 'Stock count', sign: 0 },
};
export const WASTE_REASONS = ['Expired', 'Broken', 'Spoiled', 'Over-prepared', 'Staff meal', 'Missing', 'Other'];
export const DEFAULTS = { name: 'My business', currency: 'EUR', service: 95, review: 7, window: 56, expiryDays: 7, allowNegative: false };

const DAY = 864e5;
const Z = { 85: 1.04, 90: 1.28, 95: 1.65, 97.5: 1.96, 99: 2.33 };

/** Round away floating point noise. Four decimals is a tenth of a gram on a kilo. */
export const r4 = (n) => { const x = Math.round((+n + Number.EPSILON) * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
export const uid = (p = '') => p + (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, '').slice(0, 20);

/** Local calendar day, YYYY-MM-DD. */
export function dayKey(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
/** Whole calendar days from a to b, safe across clock changes. */
export function daysBetween(a, b) {
  const n = (k) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((n(b) - n(a)) / DAY);
}

/** Reads "1,5", "1.5", "1 200,50" and "1,200.50". Returns NaN for anything else. */
export function num(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').trim().replace(/[\s\u00a0\u202f']/g, '');
  if (!s) return NaN;
  const c = s.lastIndexOf(','), p = s.lastIndexOf('.');
  if (c >= 0 && p >= 0) s = c > p ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (c >= 0) s = (s.match(/,/g).length > 1) ? s.replace(/,/g, '') : s.replace(',', '.');
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(s) ? parseFloat(s) : NaN;
}

/** Which decimal mark a file uses: "." or ",", or "" when nothing in it tells. "1,200" alone could be 1200 or 1.2. */
const unclear = (s) => /^[-+]?[1-9]\d{0,2}[.,]\d{3}$/.test(s);
export function decimalMark(values) {
  const seen = new Set();
  for (const v of values) {
    const s = String(v ?? '').replace(/[\s\u00a0\u202f']/g, ''), marks = s.match(/[.,]/g);
    if (!marks || unclear(s) || !Number.isFinite(num(s))) continue;
    const last = marks[marks.length - 1];
    seen.add(marks.length > 1 && marks.every((m) => m === last) ? (last === ',' ? '.' : ',') : last);
  }
  return seen.size === 1 ? [...seen][0] : '';
}
/** num() for files: NaN when it cannot be told what was meant. */
export function numIn(v, mark) {
  const s = String(v ?? '').replace(/[\s\u00a0\u202f']/g, '');
  if (!unclear(s)) return num(s);
  return !mark ? NaN : s.includes(mark) ? num(s) : num(s.replace(/[.,]/, ''));
}

export const sortMoves = (moves) => [...moves].sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
export const lotKey = (loc, lot, exp) => `${loc}|${lot || ''}|${exp || ''}`;

/** Movements -> stock per item: total, per place, per batch, average cost and value. */
export function project(moves) {
  const out = new Map(), undone = new Set(), wrong = {};   // wrong: received by mistake and undone later
  for (const m of moves) if (m.rev) undone.add(m.rev);
  for (const m of sortMoves(moves)) {
    let s = out.get(m.item);
    if (!s) out.set(m.item, s = { total: 0, byLoc: {}, lots: new Map(), avg: 0, value: 0, first: m.ts, last: m.ts });
    const next = r4(s.total + m.qty);
    // Only bought-in stock changes the average cost. A delivery that was undone never did.
    if (m.type === 'receive' || m.type === 'opening') {
      if (m.rev || undone.has(m.id)) wrong[m.item] = r4((wrong[m.item] || 0) + m.qty);
      else if (m.cost != null) { const had = r4(s.total - (wrong[m.item] || 0)); s.avg = had <= 0 || !s.avg ? m.cost : (had * s.avg + m.qty * m.cost) / (had + m.qty); }
    }
    s.total = next;
    s.byLoc[m.loc] = r4((s.byLoc[m.loc] || 0) + m.qty);
    const k = lotKey(m.loc, m.lot, m.exp), l = s.lots.get(k);
    if (l) { l.qty = r4(l.qty + m.qty); if (!l.qty) s.lots.delete(k); }
    else if (m.qty) s.lots.set(k, { loc: m.loc, lot: m.lot || '', exp: m.exp || '', qty: r4(m.qty) });
    s.last = m.ts;
  }
  for (const s of out.values()) s.value = Math.max(0, s.total) * s.avg;
  return out;
}
const EMPTY = Object.freeze({ total: 0, byLoc: Object.freeze({}), lots: new Map(), avg: 0, value: 0, first: 0, last: 0 });
export const stockOf = (proj, id) => proj.get(id) || EMPTY;

/** Which batches to take from: first expired, first out; undated stock last. Any shortfall goes to "no batch". */
export function allocate(stock, loc, qty) {
  const lots = [...stock.lots.values()].filter((l) => l.loc === loc && l.qty > 0)
    .sort((a, b) => (a.exp || '9999').localeCompare(b.exp || '9999') || a.lot.localeCompare(b.lot));
  const out = []; let left = r4(qty);
  for (const l of lots) {
    if (left <= 0) break;
    const q = Math.min(left, l.qty);
    out.push({ lot: l.lot, exp: l.exp, qty: r4(q) }); left = r4(left - q);
  }
  if (left > 0) {
    const none = out.find((x) => !x.lot && !x.exp);
    if (none) none.qty = r4(none.qty + left); else out.push({ lot: '', exp: '', qty: left });
  }
  return out;
}

/** Turns what a person enters into movements.
    lines: [{ item, qty (always positive, except adjust), cost?, lot?, exp? }]. Throws a readable Error when it cannot be done. */
export function record({ type, loc, to, lines, note = '', reason = '', ts = Date.now(), by = '', ref = uid('r'), po }, { proj, items, allowNegative = false }) {
  if (!TYPES[type]) throw new Error('Unknown kind of movement.');
  if (!loc) throw new Error('Choose a place.');
  if (type === 'transfer' && !to) throw new Error('Choose where the stock is going.');
  if (type === 'transfer' && to === loc) throw new Error('Choose two different places.');
  const good = lines.filter((l) => l.item && l.qty !== 0 && l.qty != null);   // NaN stays in, to be refused below
  if (!good.length) throw new Error('Add at least one item with a quantity.');
  const need = {};
  for (const l of good) {
    const it = items[l.item];
    if (!it) throw new Error('One of the items no longer exists.');
    if (!Number.isFinite(l.qty)) throw new Error(`Check the quantity of ${it.name}.`);
    if (type !== 'adjust' && l.qty < 0) throw new Error(`The quantity of ${it.name} must be above zero.`);
    if (l.cost != null && (!Number.isFinite(l.cost) || l.cost < 0)) throw new Error(`Check the cost of ${it.name}.`);
    if (outgoing(type, l.qty)) need[l.item] = r4((need[l.item] || 0) + Math.abs(l.qty));
  }
  if (!allowNegative) for (const id in need) {
    const have = stockOf(proj, id).byLoc[loc] || 0;
    if (need[id] > have) throw new Error(`${items[id].name}: only ${Math.max(0, have)} here, and you entered ${need[id]}.`);
  }
  const moves = [], base = { ts, type, ref, by, note, reason, ...(po ? { po } : {}) };
  let n = 0;
  const push = (o) => moves.push({ id: `${ref}-${String(n++).padStart(3, '0')}`, ...base, lot: '', exp: '', ...o });
  // Two lines of the same item must not both take from the same batch.
  const work = new Map();
  const live = (id) => {
    if (!work.has(id)) { const s = stockOf(proj, id); work.set(id, { ...s, lots: new Map([...s.lots].map(([k, v]) => [k, { ...v }])) }); }
    return work.get(id);
  };
  for (const l of good) {
    const s = live(l.item), avg = s.avg || items[l.item].cost || 0, extra = l.line != null ? { line: l.line } : {};
    if (!outgoing(type, l.qty)) {
      push({ item: l.item, loc, qty: r4(l.qty), cost: l.cost ?? (avg || null), lot: l.lot || '', exp: l.exp || '', ...extra });
      continue;
    }
    const q = Math.abs(l.qty);
    const take = l.lot || l.exp ? [{ lot: l.lot || '', exp: l.exp || '', qty: r4(q) }] : allocate(s, loc, q);
    for (const t of take) {
      push({ item: l.item, loc, qty: -t.qty, cost: avg, lot: t.lot, exp: t.exp, ...extra });
      if (type === 'transfer') push({ item: l.item, loc: to, qty: t.qty, cost: avg, lot: t.lot, exp: t.exp });
      const k = lotKey(loc, t.lot, t.exp), left = s.lots.get(k);
      if (left) left.qty = r4(left.qty - t.qty);
    }
  }
  return moves;
}
const outgoing = (type, qty) => TYPES[type].sign < 0 || type === 'transfer' || (type === 'adjust' && qty < 0);

/** Cancels a group of movements. Ids are fixed, so undoing twice from two devices still undoes once. */
export function undo(group, allMoves, { by = '', ts = Date.now() } = {}) {
  const done = new Set(allMoves.filter((m) => m.rev).map((m) => m.rev));
  const open = group.filter((m) => !m.rev && !done.has(m.id));
  if (!open.length) throw new Error('This was already undone.');
  return open.map((m) => ({ ...m, id: `rev-${m.id}`, ref: `rev-${m.ref}`, rev: m.id, qty: r4(-m.qty), ts, by, note: 'Undone' }));
}
/** Movements that count for statistics: undone ones and their cancellations are left out. */
export function effective(moves) {
  const gone = new Set(moves.filter((m) => m.rev).map((m) => m.rev));
  return gone.size ? moves.filter((m) => !m.rev && !gone.has(m.id)) : moves;
}

/* ---------- demand and ordering ---------- */

/** Daily use (used + sold, not waste) for every item, over the last `window` full days. */
export function demand(moves, window = 56, now = Date.now()) {
  const today = dayKey(now), res = new Map(), first = new Map();
  for (const m of effective(moves)) {
    const k = dayKey(m.ts), f = first.get(m.item);
    if (!f || k < f) first.set(m.item, k);
    if (m.type !== 'use' && m.type !== 'sale') continue;
    const ago = daysBetween(k, today);
    if (ago < 1 || ago > window) continue;
    let d = res.get(m.item);
    if (!d) res.set(m.item, d = { days: new Array(window).fill(0) });
    d.days[window - ago] += -m.qty;
  }
  for (const [id, d] of res) {
    // A new item has a short history: do not dilute it with days before it existed.
    const n = Math.min(window, Math.max(1, daysBetween(first.get(id), today)));
    const x = d.days.slice(window - n);
    d.n = n;
    d.mean = x.reduce((a, b) => a + b, 0) / n;
    d.sd = n > 1 ? Math.sqrt(x.reduce((a, b) => a + (b - d.mean) ** 2, 0) / (n - 1)) : 0;
  }
  return res;
}

/** What is still to arrive, per item. */
export function onOrder(pos) {
  const out = {};
  for (const p of Object.values(pos)) if (p.status === 'sent' || p.status === 'partial')
    for (const l of p.lines) out[l.item] = r4((out[l.item] || 0) + Math.max(0, l.qty - (l.got || 0)));
  return out;
}

/** Reorder point, target level and suggested order for one item.
    Manual minimum and maximum on the item always win over the calculated ones. */
export function plan(item, { stock, dem, supplier, incoming = 0, settings = DEFAULTS }) {
  const mean = dem?.mean || 0, sd = dem?.sd || 0;
  const lead = item.lead ?? supplier?.lead ?? 3, review = settings.review || 7, z = Z[settings.service] || 1.65;
  const safety = z * sd * Math.sqrt(lead);
  const auto = mean * lead + safety;
  const point = item.min ?? (item.whole === false ? auto : Math.ceil(r4(auto)));      // nobody can order at 48.5 bottles
  let target = item.max ?? mean * (lead + review) + z * sd * Math.sqrt(lead + review);
  if (target < point) target = point + mean * review;
  const have = stock.total, position = r4(have + incoming), pack = item.pack > 0 ? item.pack : 0;
  let order = 0;
  if (point > 0 && position <= point) {
    order = Math.max(target - position, 0);
    if (!order) order = pack || 1;                       // exactly at the minimum with no maximum set
    order = pack ? Math.ceil(r4(order / pack)) * pack : item.whole === false ? Math.ceil(r4(order * 10)) / 10 : Math.ceil(r4(order));
  }
  const cover = mean > 0 ? Math.max(0, have) / mean : null;
  const status = have < 0 ? 'negative' : have === 0 && (point > 0 || mean > 0) ? 'out' : point > 0 && have <= point ? 'low'
    : (item.max != null && have > item.max * 1.25) || (cover != null && cover > 90) ? 'excess' : 'ok';
  return { mean, sd, lead, safety, point: r4(point), target: r4(target), incoming, position, order: r4(order), cover, status, auto: item.min == null };
}

/** Whole-business view used by every screen. */
export function overview(state, now = Date.now()) {
  const settings = { ...DEFAULTS, ...state.settings };
  const proj = project(state.moves), dem = demand(state.moves, settings.window, now), inc = onOrder(state.pos);
  const rows = Object.values(state.items).filter((i) => !i.off).map((item) => {
    const stock = stockOf(proj, item.id);
    return { item, stock, plan: plan(item, { stock, dem: dem.get(item.id), supplier: state.suppliers[item.supplier], incoming: inc[item.id] || 0, settings }) };
  }).sort((a, b) => a.item.name.localeCompare(b.item.name));
  return { settings, proj, dem, rows, value: rows.reduce((a, r) => a + r.stock.value, 0) };
}

/** Batches that expired or expire within `days`. */
export function expiring(proj, items, days, now = Date.now()) {
  const today = dayKey(now), out = [];
  for (const [id, s] of proj) if (items[id]) for (const l of s.lots.values()) {
    if (!l.exp || l.qty <= 0) continue;
    const left = daysBetween(today, l.exp);
    if (left <= days) out.push({ item: items[id], ...l, left, value: l.qty * s.avg });
  }
  return out.sort((a, b) => a.left - b.left || b.value - a.value);
}

/** What a unit costs to buy: the item's price, else what was paid so far, else null. An empty price is not a free item. */
export const price = (item, stock) => item.cost || (stock?.avg ? r4(stock.avg) : null);

/** Suggested orders grouped by supplier. */
export function suggestions(ov, suppliers) {
  const by = new Map();
  for (const r of ov.rows) if (r.plan.order > 0) {
    const id = suppliers[r.item.supplier] ? r.item.supplier : '';
    if (!by.has(id)) by.set(id, { supplier: suppliers[id] || null, lines: [], total: 0 });
    const g = by.get(id), cost = price(r.item, r.stock);
    g.lines.push({ item: r.item, qty: r.plan.order, cost, plan: r.plan, stock: r.stock }); g.total += r.plan.order * (cost || 0);
  }
  return [...by.values()].sort((a, b) => b.total - a.total);
}

/* ---------- purchase orders ---------- */
export function nextNo(prefix, docs, now = Date.now()) {
  const d = new Date(now), p = `${prefix}-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}-`;
  const top = Object.values(docs).reduce((m, x) => x.no?.startsWith(p) ? Math.max(m, parseInt(x.no.slice(p.length), 10) || 0) : m, 0);
  return p + String(top + 1).padStart(3, '0');
}
export const poTotal = (po) => po.lines.reduce((a, l) => a + l.qty * (l.cost || 0), 0);
export function poStatus(po) {
  if (po.status === 'draft' || po.status === 'cancelled') return po.status;
  if (po.closed) return 'received';
  const some = po.lines.some((l) => l.got > 0), all = po.lines.every((l) => (l.got || 0) >= l.qty);
  return all ? 'received' : some ? 'partial' : 'sent';
}
/** got: [{ line, qty, cost, lot, exp }]. Returns the updated order and its movements. */
export function receive(po, got, ctx) {
  if (!['sent', 'partial'].includes(po.status)) throw new Error('Only an order that was sent can be received.');
  const rows = got.filter((g) => g.qty !== 0 && g.qty != null);
  for (const g of rows) {
    const it = ctx.items[po.lines[g.line].item];
    if (it?.lots && !g.exp && !g.lot) throw new Error(`Enter the expiry date or batch of ${it.name}.`);
  }
  const moves = record({ type: 'receive', loc: ctx.loc || po.loc, by: ctx.by, ts: ctx.ts, po: po.id, note: po.no,
    lines: rows.map((g) => ({ item: po.lines[g.line].item, qty: g.qty, cost: g.cost ?? po.lines[g.line].cost, lot: g.lot, exp: g.exp, line: g.line })) }, ctx);
  const lines = po.lines.map((l, i) => ({ ...l, got: r4((l.got || 0) + rows.filter((g) => g.line === i).reduce((a, g) => a + g.qty, 0)) }));
  const next = { ...po, lines };
  return { po: { ...next, status: poStatus(next) }, moves };
}
/** Takes undone deliveries off the order again. */
export function unreceive(po, reversals) {
  const lines = po.lines.map((l, i) => ({ ...l, got: Math.max(0, r4((l.got || 0) + reversals.filter((m) => m.po === po.id && m.line === i).reduce((a, m) => a + m.qty, 0))) }));
  const next = { ...po, lines, closed: false, status: 'sent' };
  return { ...next, status: poStatus(next) };
}

/* ---------- stock counts ---------- */
export function countLines(state, proj, loc, cat = '') {
  const out = [];
  for (const it of Object.values(state.items)) {
    if (it.off || (cat && it.cat !== cat)) continue;
    const s = stockOf(proj, it.id), lots = [...s.lots.values()].filter((l) => l.loc === loc);
    if (it.lots && lots.length) lots.sort((a, b) => a.exp.localeCompare(b.exp)).forEach((l) => out.push({ item: it.id, lot: l.lot, exp: l.exp, counted: null, book: null }));
    else if (s.byLoc[loc] !== undefined || it.home === loc) out.push({ item: it.id, lot: '', exp: '', counted: null, book: null });
  }
  return out.sort((a, b) => state.items[a.item].name.localeCompare(state.items[b.item].name) || a.exp.localeCompare(b.exp));
}
export function bookQty(proj, items, loc, line) {
  const s = stockOf(proj, line.item);
  return items[line.item]?.lots ? s.lots.get(lotKey(loc, line.lot, line.exp))?.qty || 0 : s.byLoc[loc] || 0;
}
/** The difference is measured against the book stock at the moment each line was counted,
    so deliveries and sales made while people are still counting do not turn into false differences. */
export function postCount(count, { proj, items, by = '', ts = Date.now() }) {
  if (count.status !== 'open') throw new Error('This count is already finished.');
  const done = count.lines.filter((l) => l.counted != null);
  if (!done.length) throw new Error('Count at least one item first.');
  const moves = [];
  done.forEach((l, i) => {
    const diff = r4(l.counted - l.book);
    if (!diff) return;
    const s = stockOf(proj, l.item), base = { ts, type: 'count', ref: `c-${count.id}`, by, note: count.no, reason: '', item: l.item, loc: count.loc, cost: s.avg || items[l.item]?.cost || 0 };
    // Items without batch tracking may still sit in several batches from earlier: take from those first.
    const parts = items[l.item]?.lots || diff > 0 ? [{ lot: l.lot, exp: l.exp, qty: diff }] : allocate(s, count.loc, -diff).map((p) => ({ ...p, qty: -p.qty }));
    parts.forEach((p, j) => moves.push({ id: `c-${count.id}-${i}-${j}`, ...base, lot: p.lot, exp: p.exp, qty: p.qty }));
  });
  return { count: { ...count, status: 'posted', posted: ts, postedBy: by }, moves };
}
export function countResult(count, proj, items) {
  let diff = 0, abs = 0, counted = 0, exact = 0;
  for (const l of count.lines) if (l.counted != null) {
    const d = r4(l.counted - l.book), c = stockOf(proj, l.item).avg || items[l.item]?.cost || 0;
    counted++; if (!d) exact++; diff += d * c; abs += Math.abs(d * c);
  }
  return { counted, total: count.lines.length, exact, diff, abs, accuracy: counted ? exact / counted : null };
}

/* ---------- recipes ---------- */
export function recipeCost(r, proj, items) {
  const sum = r.lines.reduce((a, l) => a + l.qty * (stockOf(proj, l.item).avg || items[l.item]?.cost || 0), 0);
  const cost = sum / (r.yield > 0 ? r.yield : 1);
  return { cost, margin: r.price > 0 ? (r.price - cost) / r.price : null };
}
/** sold: [{ recipe, qty }] -> [{ item, qty }] added up per ingredient. */
export function explode(sold, recipes) {
  const need = {};
  for (const s of sold) for (const l of recipes[s.recipe].lines) need[l.item] = (need[l.item] || 0) + l.qty * s.qty / (recipes[s.recipe].yield || 1);
  return Object.entries(need).map(([item, qty]) => ({ item, qty: r4(qty) }));
}

/* ---------- reports ---------- */
/** ABC by value used (80/95 %), XYZ by how steady weekly use is (variation under 0.5, under 1, above). */
export function classify(ov) {
  const rows = ov.rows.map((r) => {
    const d = ov.dem.get(r.item.id), cost = r.stock.avg || r.item.cost || 0;
    let xyz = '';
    if (d && d.n >= 14) {
      const x = d.days.slice(-Math.floor(d.n / 7) * 7), w = [];
      for (let i = 0; i < x.length; i += 7) w.push(x.slice(i, i + 7).reduce((a, b) => a + b, 0));
      const mean = w.reduce((a, b) => a + b, 0) / w.length, sd = Math.sqrt(w.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, w.length - 1));
      xyz = !mean ? '' : sd / mean < .5 ? 'X' : sd / mean < 1 ? 'Y' : 'Z';
    }
    return { ...r, used: (d ? d.mean * d.n : 0) * cost, xyz };
  }).sort((a, b) => b.used - a.used);
  const total = rows.reduce((a, r) => a + r.used, 0);
  let run = 0;
  for (const r of rows) { r.abc = !r.used ? '' : run < total * .8 ? 'A' : run < total * .95 ? 'B' : 'C'; run += r.used; }
  return rows;
}
/** Money out per week, oldest first. */
export function weekly(moves, types, weeks = 12, now = Date.now()) {
  const today = dayKey(now), out = Array.from({ length: weeks }, (_, i) => ({ from: addDays(now, -7 * (weeks - i) + 1), value: 0 }));
  for (const m of effective(moves)) if (types.includes(m.type)) {
    const ago = daysBetween(dayKey(m.ts), today), i = weeks - 1 - Math.floor(ago / 7);
    if (ago >= 0 && i >= 0) out[i].value += -m.qty * (m.cost || 0);
  }
  return out;
}
/** Stock level at the end of each of the last `days` days. */
export function history(moves, item, days = 60, now = Date.now()) {
  const today = dayKey(now), change = new Array(days).fill(0); let bal = 0;
  for (const m of moves) if (m.item === item) {
    const ago = daysBetween(dayKey(m.ts), today);
    if (ago >= days) bal += m.qty; else change[days - 1 - Math.max(0, ago)] += m.qty;
  }
  return change.map((c, i) => ({ t: addDays(now, i - days + 1), qty: bal = r4(bal + c) }));
}

/* ---------- roles ---------- */
const CAN = {
  view: ['owner', 'manager', 'staff', 'viewer'], move: ['owner', 'manager', 'staff'], count: ['owner', 'manager', 'staff'],
  adjust: ['owner', 'manager'], edit: ['owner', 'manager'], order: ['owner', 'manager'], undo: ['owner', 'manager'], team: ['owner'],
};
export const can = (role, what) => !!CAN[what]?.includes(role);
