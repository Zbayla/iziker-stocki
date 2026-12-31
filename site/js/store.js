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
  let state = blank(), revs = {}, cursor = { docs: 0, moves: 0 }, outbox = [], status = cloud ? 'connecting' : 'local';
  let busy = null, again = false, warned = false, gone = false;

  const save = async () => {
    if (await kv.set(key, { state, revs, cursor, outbox }) || warned) return;
    warned = true; onNotice('This browser cannot save data. Changes are lost when you close the page.', 'bad');
  };
  const setStatus = (s) => { if (s !== status) { status = s; onChange('status'); } };
  function applyDoc(coll, id, data, deleted) {
    if (coll === 'settings') { state.settings = deleted ? {} : data; return; }
    if (deleted) delete state[coll][id]; else state[coll][id] = data;
  }
  function addMoves(list) {
    if (!list.length) return;
    const ids = new Set(list.map((m) => m.id));
    state.moves = [...state.moves.filter((m) => !ids.has(m.id)), ...list];
  }
  const applyOp = (op) => { op.docs.forEach((d) => { applyDoc(d.coll, d.id, d.data, d.deleted); revs[`${d.coll}/${d.id}`] = d.base + 1; }); addMoves(op.moves); };

  /** docs: [{ coll, id, data }] or [{ coll, id, deleted: true }]. Applied together or not at all. */
  function commit({ docs = [], moves = [] }) {
    const op = structuredClone({
      docs: docs.map(({ coll, id, data, deleted }) => ({ coll, id, base: revs[`${coll}/${id}`] || 0, data: data || state[coll][id] || {}, ...(deleted ? { deleted } : {}) })), moves });
    applyOp(op);
    if (cloud) outbox.push(op);
    const saved = save(); onChange('data');
    if (cloud) sync();
    return saved;
  }

  async function pull() {
    let news = false;
    const mine = (r) => outbox.some((o) => o.docs.some((d) => d.coll === r.coll && d.id === r.id));
    cursor.docs = await cloud.pullDocs(cursor.docs, (rows) => rows.forEach((r) => {
      if (mine(r)) return;                             // an unsent change of ours wins on screen; the server decides when it is sent
      applyDoc(r.coll, r.id, r.data, r.deleted); revs[`${r.coll}/${r.id}`] = r.rev; news = true;
    }));
    cursor.moves = await cloud.pullMoves(cursor.moves, (rows) => { addMoves(rows); news = true; });
    return news;
  }
  /** Throw away what this device thinks and start from the server, then put the unsent actions back on top. */
  async function rebuild() {
    const keep = { state, revs, cursor };
    state = blank(); revs = {}; cursor = { docs: 0, moves: 0 };
    const waiting = outbox; outbox = [];
    try { await pull(); } catch (e) { ({ state, revs, cursor } = keep); outbox = [...waiting, ...outbox]; throw e; }
    outbox = [...waiting, ...outbox];
    outbox.forEach(applyOp);
  }
  async function round() {
    let refused = false, news = false;
    while (outbox.length) {
      const op = outbox[0];
      try { await cloud.push(op); outbox.shift(); } catch (e) {
        if (e.network || e.status === 401) throw e;
        outbox.shift(); refused = true;
        const clash = e.code === 'PT409' || e.code === '23505' || e.status === 409;
        onNotice(clash ? 'Someone else changed the same thing first, so your last change was not saved. You now see the latest version.' : `Not saved: ${e.message}`, 'bad');
      }
      if (gone) return;
      await save();
    }
    if (refused) { await rebuild(); news = true; } else news = await pull();
    if (gone) return;
    await save(); setStatus('live');
    if (news) onChange('data');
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
    get state() { return state; }, get status() { return status; }, get waiting() { return outbox.length; }, me, commit, sync,
    async load() {
      const d = await kv.get(key);
      if (!d) return false;
      state = { ...blank(), ...d.state }; revs = d.revs || {}; cursor = d.cursor || cursor; outbox = d.outbox || [];
      return true;
    },
    async replace(next) { state = { ...blank(), ...next }; revs = {}; await save(); onChange('data'); },
    async wipe() { gone = true; await kv.del(key); },
    stop() { gone = true; },
  };
}
