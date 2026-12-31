/* The app's memory. Every change is one action: { docs, moves }. It is applied here at once and kept on this device,
   then sent to the server when there is a connection. The server may refuse an action; then this device goes back
   to what the server has and says so. */
export const COLLS = ['settings', 'items', 'locations', 'suppliers', 'recipes', 'pos', 'counts'];
export const blank = () => ({ settings: {}, items: {}, locations: {}, suppliers: {}, recipes: {}, pos: {}, counts: {}, moves: [] });

/** Small key-value store on IndexedDB, or in memory when the browser refuses. */
export function openKv(name = 'stocki') {
  if (!globalThis.indexedDB) return memoryKv();
  const db = new Promise((ok, no) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const mem = memoryKv();
  const run = async (mode, f) => {
    const d = await db;
    return new Promise((ok, no) => { const t = d.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); });
  };
  return {
    durable: db.then(() => true, () => false),
    get: (k) => run('readonly', (s) => s.get(k)).catch(() => mem.get(k)),
    set: async (k, v) => { try { await run('readwrite', (s) => s.put(v, k)); return true; } catch { await mem.set(k, v); return false; } },
    del: (k) => run('readwrite', (s) => s.delete(k)).catch(() => mem.del(k)),
  };
}
export function memoryKv() {
  const m = new Map();
  return { durable: Promise.resolve(false), get: async (k) => structuredClone(m.get(k)), set: async (k, v) => { m.set(k, structuredClone(v)); return true; }, del: async (k) => { m.delete(k); } };
}

export function createStore({ kv, cloud = null, key, me, onChange = () => {}, onNotice = () => {} }) {
  let state = blank(), revs = {}, cursor = { docs: 0, moves: 0 }, outbox = [], stale = false, status = cloud ? 'connecting' : 'local';
  let busy = null, again = false, warned = false, gone = false;

  const save = async () => {
    if (gone || await kv.set(key, { state, revs, cursor, outbox, stale }) || warned) return;
    warned = true; onNotice('This browser cannot save data. Changes are lost when you close the page.', 'bad');
  };
  const name = (d) => `${d.coll}/${d.id}`;
  const setStatus = (s) => { if (s !== status) { status = s; onChange('status'); } };
  function applyDoc(to, { coll, id, data, deleted, patch }) {
    if (patch) {                                       // one line of a stock count, so that people can count together
      const c = to[coll][id]; if (c) to[coll][id] = { ...c, lines: c.lines.map((l, i) => i === patch.line ? { ...l, counted: patch.counted, book: patch.book } : l) };
    } else if (coll === 'settings') to.settings = deleted ? {} : data;
    else if (deleted) delete to[coll][id]; else to[coll][id] = data;
  }
  function addMoves(to, list) {
    if (!list.length) return;
    const ids = new Set(list.map((m) => m.id));
    to.moves = [...to.moves.filter((m) => !ids.has(m.id)), ...list];
  }
  /** Version -1 means "unknown after a refusal": the server refuses it, so nobody's work is overwritten by a guess. */
  const applyOp = (op) => { op.docs.forEach((d) => { applyDoc(state, d); revs[name(d)] = d.base < 0 ? -1 : d.base + 1; }); addMoves(state, op.moves); };
  const rev = (coll, id) => revs[`${coll}/${id}`] || 0;

  /** docs: [{ coll, id, data }], [{ coll, id, deleted: true }] or [{ coll, id, patch }]. Applied together or not at all.
      Give `base` (from rev()) when the person was looking at an older version, such as an open form. */
  function commit({ docs = [], moves = [] }) {
    if (gone) throw new Error('Stocki is open in another tab. Continue there.');
    if (docs.some((d) => d.base !== undefined && d.base !== rev(d.coll, d.id))) throw new Error('Someone else changed this in the meantime. Close this and open it again.');
    const op = structuredClone({
      docs: docs.map(({ coll, id, data, deleted, patch }) => ({ coll, id, base: rev(coll, id), ...(patch ? { patch } : { data: data || state[coll][id] || {} }), ...(deleted ? { deleted } : {}) })), moves });
    applyOp(op);
    if (cloud) outbox.push(op);
    const saved = save(); onChange('data');
    if (cloud) sync();
    return saved;
  }

  async function pull() {
    let news = false;
    const mine = (r) => outbox.flatMap((o) => o.docs).filter((d) => name(d) === name(r));
    try {
      cursor.docs = await cloud.pullDocs(cursor.docs, (rows) => rows.forEach((r) => {
        const own = mine(r);
        if (own.some((d) => !d.patch)) return;         // an unsent change of ours wins on screen; the server decides when it is sent
        applyDoc(state, r); own.forEach((d) => applyDoc(state, d)); revs[name(r)] = r.rev + own.length; news = true;
      }));
      cursor.moves = await cloud.pullMoves(cursor.moves, (rows) => { addMoves(state, rows); news = true; });
    } finally { if (news) onChange('data'); }          // also when the connection broke halfway
  }
  /** Downloads everything next to what is on screen, swaps it in, then puts the unsent actions back on top. */
  async function rebuild() {
    const next = blank(), r = {}, c = { docs: 0, moves: 0 };
    c.docs = await cloud.pullDocs(0, (rows) => rows.forEach((x) => { applyDoc(next, x); r[name(x)] = x.rev; }));
    c.moves = await cloud.pullMoves(0, (rows) => addMoves(next, rows));
    state = next; revs = r; cursor = c; stale = false;
    outbox.forEach(applyOp); onChange('data');
  }
  /** Takes a refused action back, with every later one that was built on it. */
  function refuse() {
    const docs = new Set(), ids = new Set(), lose = (o) => { o.docs.forEach((d) => docs.add(name(d))); o.moves.forEach((m) => ids.add(m.id)); };
    const before = outbox.length;
    outbox = outbox.filter((o, i) => {
      if (i && !o.docs.some((d) => docs.has(name(d))) && !o.moves.some((m) => m.rev && ids.has(m.rev))) return true;
      lose(o); return false;
    });
    docs.forEach((k) => { revs[k] = -1; }); state.moves = state.moves.filter((m) => !ids.has(m.id)); stale = true;
    onChange('data');
    return before - outbox.length;
  }
  async function round() {
    while (outbox.length) {
      try { await cloud.push(outbox[0]); if (gone) return; outbox.shift(); } catch (e) {
        if (e.network || e.status === 401) throw e;
        if (gone) return;
        const n = refuse(), clash = e.code === 'PT409' || e.code === '23505' || e.status === 409;
        onNotice(clash ? `Someone else changed the same thing first, so your last ${n > 1 ? `${n} changes were` : 'change was'} not saved. You now see the latest version.` : `Not saved: ${e.message}`, 'bad');
      }
      await save();
    }
    if (stale) await rebuild(); else await pull();
    if (gone) return;
    await save(); setStatus('live');
  }
  function sync() {
    if (!cloud || gone) return Promise.resolve();
    if (busy) { again = true; return busy; }
    busy = (async () => {
      try { do { again = false; await round(); } while (again && !gone); }
      catch (e) {
        if (e.status === 401) { setStatus('signedout'); return; }
        setStatus('offline'); if (!e.network) console.error(e);
      } finally { busy = null; }
    })();
    return busy;
  }
  return {
    get state() { return state; }, get status() { return status; }, get waiting() { return outbox.length; }, me, commit, sync, rev,
    async load() {
      const d = await kv.get(key);
      if (!d) return false;
      state = { ...blank(), ...d.state }; revs = d.revs || {}; cursor = d.cursor || cursor; outbox = d.outbox || []; stale = !!d.stale;
      return true;
    },
    async replace(next) { state = { ...blank(), ...next }; revs = {}; await save(); onChange('data'); },
    async wipe() { gone = true; await kv.del(key); },
    stop() { gone = true; },
  };
}
