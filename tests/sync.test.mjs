/* Two devices, one server: the real store and client against the real schema in PGlite, behind a tiny stand-in for Supabase's REST API. */
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { createCloud } from '../site/js/cloud.js';
import { createStore, memoryKv } from '../site/js/store.js';
import { demo } from '../site/js/demo.js';
import * as C from '../site/js/core.js';

let db, offline = false, loseAnswer = false, breakPull = false;
const file = (n) => readFileSync(new URL('../supabase/' + n, import.meta.url), 'utf8');
const answer = (status, data) => ({ ok: status < 400, status, text: async () => JSON.stringify(data) });
let chain = Promise.resolve();
const fetch = (url, o) => (chain = chain.then(() => serve(url, o), () => serve(url, o)));
async function serve(url, { headers, body }) {
  if (offline) throw new TypeError('network');
  const u = new URL(url), b = body && JSON.parse(body);
  if (u.pathname === '/auth/v1/token') return b.password === 'right' ? answer(200, { access_token: b.email, refresh_token: 'r', expires_in: 3600, user: { email: b.email } }) : answer(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
  await db.exec('set role authenticated');
  await db.query(`select set_config('request.jwt', $1, false)`, [JSON.stringify({ email: headers.Authorization.slice(7) })]);
  try {
    const name = u.pathname.split('/').pop();
    if (name === 'stk_push') { await db.query('select public.stk_push($1::jsonb)', [JSON.stringify(b.p)]); if (loseAnswer) { loseAnswer = false; throw new TypeError('lost'); } return answer(200, 1); }
    if (breakPull && name === 'stk_moves') throw new TypeError('network');
    let where = 'true'; const seq = u.searchParams.get('seq'), or = u.searchParams.get('or');
    if (seq) where = `seq > ${+seq.slice(3)}`;
    if (or) { const [, s, , id] = or.match(/^\(seq\.gt\.(\d+),and\(seq\.eq\.(\d+),id\.gt\."(.*)"\)\)$/); where = `(seq > ${s} or (seq = ${s} and id > '${id}'))`; }
    // The database sorts text by its own rules; a server page is small here so that paging is really used.
    const { rows } = await db.query(`select to_jsonb(t) j from public.${name} t where ${where} ${/docs|moves/.test(name) ? 'order by seq, id limit 40' : ''}`);
    return answer(200, rows.map((r) => r.j));
  } catch (e) { if (e instanceof TypeError) throw e; return answer(e.code === 'PT409' ? 409 : e.code === '42501' ? 403 : 400, { code: e.code, message: e.message }); }
  finally { await db.exec('reset role'); }
}
const box = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
async function device(email, kv = memoryKv()) {
  const cloud = createCloud({ url: 'https://test.supabase.co', anonKey: 'k' }, { fetch, storage: box() });
  await cloud.signIn(email, 'right');
  const notes = [], s = createStore({ kv, cloud, key: 'live', me: await cloud.me(), onNotice: (t) => notes.push(t) });
  await s.load(); await s.sync();
  return Object.assign(s, { notes, kv });
}
const total = (s, id) => C.stockOf(C.project(s.state.moves), id).total;
const move = (s, type, item, qty, loc = 'loc-bar') => s.commit({ moves: C.record({ type, loc, by: '?', lines: [{ item, qty }] }, { proj: C.project(s.state.moves), items: s.state.items }) });

before(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth to authenticated;
    create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt', true), '')::jsonb $$;`);
  await db.exec(file('schema.sql')); await db.exec(file('bootstrap.sql'));
  await db.exec(`insert into public.stk_members (email, org, name, role) select 'sam@example.com', id, 'Sam', 'staff' from public.stk_orgs`);
});

test('the demo business is healthy and gives every screen something to do', () => {
  const s = demo(new Date(2026, 5, 15, 14).getTime()), ov = C.overview(s, new Date(2026, 5, 15, 14).getTime());
  assert.ok(s.moves.length > 1500); assert.equal(new Set(s.moves.map((m) => m.id)).size, s.moves.length);
  assert.ok(ov.rows.every((r) => r.stock.total >= 0)); assert.ok([...ov.proj.values()].every((x) => [...x.lots.values()].every((l) => l.qty > 0)));
  const need = ov.rows.filter((r) => r.plan.order > 0).length; assert.ok(need >= 3 && need <= 12, `to order: ${need}`);
  assert.ok(C.expiring(ov.proj, s.items, 7, new Date(2026, 5, 15, 14).getTime()).length > 0);
  assert.ok(Object.values(s.pos).some((p) => p.status === 'partial'));
});
test('a whole business goes up and comes down the same on another device, over many pages', async () => {
  const a = await device('owner@example.com'), d = demo();
  const docs = ['items', 'locations', 'suppliers', 'recipes'].flatMap((coll) => Object.values(d[coll]).map((data) => ({ coll, id: data.id, data })));
  a.commit({ docs: [...docs, { coll: 'settings', id: 'main', data: d.settings }], moves: d.moves.slice(0, 300).map(({ po, line, ...m }) => m) });
  await a.sync(); assert.deepEqual(a.notes, []); assert.equal(a.waiting, 0); assert.equal(a.status, 'live');
  const b = await device('sam@example.com');
  assert.deepEqual(b.state.items, a.state.items); assert.equal(b.state.moves.length, 300); assert.equal(total(b, 'it-milk'), total(a, 'it-milk')); assert.equal(b.state.settings.name, 'Harbour Café');
});
test('work done without a connection is kept, survives a restart and is sent later', async () => {
  const a = await device('owner@example.com'), b = await device('sam@example.com'), had = total(a, 'it-gin');
  offline = true; move(b, 'sale', 'it-gin', 2); await b.sync();
  assert.equal(b.status, 'offline'); assert.equal(total(b, 'it-gin'), C.r4(had - 2)); assert.equal(b.waiting, 1);
  offline = false;
  const again = await device('sam@example.com', b.kv); assert.equal(again.waiting, 0);
  await a.sync(); assert.equal(total(a, 'it-gin'), C.r4(had - 2)); assert.equal(a.state.moves.at(-1).by, 'Sam');
});
test('the answer gets lost: the action is sent again and still counts once', async () => {
  const a = await device('owner@example.com'), had = total(a, 'it-gin');
  loseAnswer = true; move(a, 'sale', 'it-gin', 1); await a.sync(); assert.equal(a.waiting, 1);
  await a.sync(); assert.equal(a.waiting, 0);
  assert.equal(total(await device('sam@example.com'), 'it-gin'), C.r4(had - 1));
});
test('the same delivery received on two devices comes in once', async () => {
  const a = await device('owner@example.com');
  a.commit({ docs: [{ coll: 'pos', id: 'po-1', data: { id: 'po-1', no: 'PO-1', status: 'sent', loc: 'loc-bar', lines: [{ item: 'it-gin', qty: 6, cost: 15 }] } }] }); await a.sync();
  const b = await device('sam@example.com'), had = total(a, 'it-gin');
  const get = (s) => { const r = C.receive(s.state.pos['po-1'], [{ line: 0, qty: 6 }], { proj: C.project(s.state.moves), items: s.state.items, by: 'x' }); s.commit({ docs: [{ coll: 'pos', id: 'po-1', data: r.po }], moves: r.moves }); };
  offline = true; get(a); get(b); await a.sync(); await b.sync(); offline = false;
  await b.sync(); await a.sync();
  assert.equal(b.notes.length, 0); assert.match(a.notes[0], /Someone else/);
  for (const s of [a, b]) { assert.equal(total(s, 'it-gin'), C.r4(had + 6)); assert.equal(s.state.pos['po-1'].status, 'received'); }
});
test('an action the role does not allow is taken back, later work stays', async () => {
  const b = await device('sam@example.com'), had = total(b, 'it-gin');
  offline = true; b.commit({ docs: [{ coll: 'items', id: 'it-gin', data: { ...b.state.items['it-gin'], name: 'Hacked' } }] }); move(b, 'sale', 'it-gin', 1); await b.sync(); offline = false;
  await b.sync();
  assert.match(b.notes[0], /role cannot change/); assert.notEqual(b.state.items['it-gin'].name, 'Hacked'); assert.equal(total(b, 'it-gin'), C.r4(had - 1)); assert.equal(b.waiting, 0);
});
test('wrong password gives a clear error and no session', async () => {
  const cloud = createCloud({ url: 'https://test.supabase.co', anonKey: 'k' }, { fetch, storage: box() });
  await assert.rejects(cloud.signIn('owner@example.com', 'wrong'), (e) => e.code === 'invalid_credentials'); assert.equal(cloud.signedIn, false);
});

/* ---------- found in review ---------- */
const po = (id, x = {}) => ({ coll: 'pos', id, data: { id, no: id, status: 'sent', loc: 'loc-bar', lines: [{ item: 'it-gin', qty: 8, cost: 15 }], ...x } });
const take = (s, id, n) => { const r = C.receive(s.state.pos[id], [{ line: 0, qty: n }], { proj: C.project(s.state.moves), items: s.state.items, by: 'x' }); s.commit({ docs: [{ coll: 'pos', id, data: r.po }], moves: r.moves }); };

test('two queued changes built on each other fall together: a colleague is never overwritten by a guess', async () => {
  const a = await device('owner@example.com'); a.commit({ docs: [po('po-2')] }); await a.sync();
  const b = await device('sam@example.com'), had = total(a, 'it-gin');
  offline = true; take(b, 'po-2', 5); take(b, 'po-2', 3); move(b, 'sale', 'it-gin', 1); await b.sync(); offline = false;
  a.commit({ docs: [{ coll: 'pos', id: 'po-2', data: { ...a.state.pos['po-2'], note: 'Leave at the back door' } }] }); await a.sync();
  await b.sync(); await a.sync();
  assert.equal(b.notes.length, 1); assert.match(b.notes[0], /2 changes were/);
  for (const s of [a, b]) { assert.equal(s.state.pos['po-2'].note, 'Leave at the back door'); assert.equal(s.state.pos['po-2'].status, 'sent'); assert.equal(total(s, 'it-gin'), C.r4(had - 1)); }
});
test('the connection breaks during the download after a refusal: nothing refused stays, new work is kept', async () => {
  const b = await device('sam@example.com'), had = total(b, 'it-gin'), items = Object.keys(b.state.items).length;
  offline = true; b.commit({ docs: [{ coll: 'items', id: 'it-gin', data: { ...b.state.items['it-gin'], name: 'Hacked' } }], moves: C.record({ type: 'sale', loc: 'loc-bar', by: '', lines: [{ item: 'it-gin', qty: 1 }] }, { proj: C.project(b.state.moves), items: b.state.items }) });
  offline = false; breakPull = true; await b.sync();
  assert.equal(b.status, 'offline'); assert.equal(total(b, 'it-gin'), had); assert.equal(Object.keys(b.state.items).length, items);
  move(b, 'sale', 'it-gin', 1); await b.sync(); assert.equal(total(b, 'it-gin'), C.r4(had - 1));
  breakPull = false;
  const again = await device('sam@example.com', b.kv);                       // also after a restart
  assert.notEqual(again.state.items['it-gin'].name, 'Hacked'); assert.equal(total(again, 'it-gin'), C.r4(had - 1)); assert.equal(again.waiting, 0);
});
test('two people count together, and finishing on an old view is refused', async () => {
  const a = await device('owner@example.com'), line = (item) => ({ item, lot: '', exp: '', counted: null, book: null });
  a.commit({ docs: [{ coll: 'counts', id: 'cnt-1', data: { id: 'cnt-1', no: 'SC-1', loc: 'loc-bar', status: 'open', lines: [line('it-gin'), line('it-tonic'), line('it-milk')] } }] }); await a.sync();
  const b = await device('sam@example.com'), put = (s, i, n) => s.commit({ docs: [{ coll: 'counts', id: 'cnt-1', patch: { line: i, counted: n, book: 1 } }] });
  offline = true; put(a, 0, 4); put(b, 1, 9); put(b, 2, 2); await a.sync(); await b.sync(); offline = false;
  await b.sync();
  a.commit({ docs: [{ coll: 'counts', id: 'cnt-1', data: { ...a.state.counts['cnt-1'], status: 'posted' } }] }); await a.sync(); await b.sync();
  assert.match(a.notes[0], /Someone else/);
  for (const s of [a, b]) { assert.deepEqual(s.state.counts['cnt-1'].lines.map((l) => l.counted), [4, 9, 2]); assert.equal(s.state.counts['cnt-1'].status, 'open'); }
  assert.equal(b.notes.length, 0);
  a.commit({ docs: [{ coll: 'counts', id: 'cnt-1', base: a.rev('counts', 'cnt-1'), data: { ...a.state.counts['cnt-1'], status: 'posted' } }] }); await a.sync(); await b.sync();
  assert.equal(b.state.counts['cnt-1'].status, 'posted'); put(b, 0, 7); await b.sync();
  assert.match(b.notes[0], /already finished/); assert.equal(b.state.counts['cnt-1'].lines[0].counted, 4);
});
test('a form that was opened before a change cannot save over it', async () => {
  const a = await device('owner@example.com'), b = await device('sam@example.com');
  a.commit({ docs: [po('po-3')] }); await a.sync(); await b.sync();
  const base = a.rev('pos', 'po-3'), seen = a.state.pos['po-3'];
  take(b, 'po-3', 8); await b.sync(); await a.sync();
  assert.throws(() => a.commit({ docs: [{ coll: 'pos', id: 'po-3', base, data: { ...seen, status: 'cancelled' } }] }), /Someone else changed this/);
  assert.equal(a.state.pos['po-3'].status, 'received');
});
test('an answer cut off halfway is "no connection", not "not saved"', async () => {
  const s = box(), cut = { ok: true, status: 200, text: async () => { throw new TypeError('aborted'); } };
  const cloud = createCloud({ url: 'https://test.supabase.co', anonKey: 'k' }, { fetch: async () => cut, storage: s });
  await assert.rejects(cloud.signIn('a@example.com', 'right'), (e) => e.network === true);
});
test('a second tab that already renewed the sign-in is followed, not signed out', async () => {
  const s = box(), old = { access_token: 'a1', refresh_token: 'r1', expires_at: 1, user: { email: 'a@example.com' } }, KEY = 'sb-test-auth-token'; s.setItem(KEY, JSON.stringify(old));
  let used = '';
  const cloud = createCloud({ url: 'https://test.supabase.co', anonKey: 'k' }, { storage: s, fetch: async (u, o) => { if (u.includes('/token')) { s.setItem(KEY, JSON.stringify({ ...old, access_token: 'a2', refresh_token: 'r2', expires_at: 9e9 })); return answer(400, { msg: 'Already Used' }); } used = o.headers.Authorization; return answer(200, []); } });
  await cloud.pullDocs(0, () => {}); assert.equal(used, 'Bearer a2'); assert.ok(s.getItem(KEY));
});
