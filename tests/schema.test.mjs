/* Runs the real schema in a real Postgres (PGlite, in this process) and tries to break the rules. */
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const file = (n) => readFileSync(new URL('../supabase/' + n, import.meta.url), 'utf8');
let db;
const as = async (email, fn) => {
  await db.exec(`set role ${email ? 'authenticated' : 'anon'}`);
  await db.query(`select set_config('request.jwt', $1, false)`, [JSON.stringify(email ? { email } : {})]);
  try { return await fn(); } finally { await db.exec('reset role'); }
};
const push = (email, p) => as(email, () => db.query('select public.stk_push($1::jsonb) n', [JSON.stringify(p)]));
const rows = (email, sql) => as(email, async () => (await db.query(sql)).rows);
const doc = (coll, id, data = {}, base = 0, x = {}) => ({ coll, id, base, data, ...x });
let n = 0;
const move = (o = {}) => ({ id: 'm' + ++n, ts: new Date().toISOString(), type: 'receive', item: 'gin', loc: 'bar', qty: 5, cost: 2, ref: 'r' + n, ...o });

before(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth to anon, authenticated;
    create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt', true), '')::jsonb $$;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;`);
  await db.exec(file('schema.sql'));
  await db.exec(file('schema.sql'));                       // safe to run twice
  await db.exec(file('bootstrap.sql'));
  await as('owner@example.com', () => db.exec(`select public.stk_member_set('Boss@Example.com','Boss','manager');
    select public.stk_member_set('staff@example.com','Sam','staff'); select public.stk_member_set('look@example.com','Lou','viewer')`));
  await db.exec(`with o as (insert into public.stk_orgs (name) values ('Rival') returning id)
    insert into public.stk_members (email, org, role) select 'rival@example.com', id, 'owner' from o`);
  await push('boss@example.com', { docs: [doc('items', 'gin', { name: 'Gin' }), doc('locations', 'bar', { name: 'Bar' })] });
});

test('people see only their own business; strangers and signed-out visitors see nothing', async () => {
  assert.equal((await rows('staff@example.com', 'select * from public.stk_docs')).length, 2);
  assert.equal((await rows('rival@example.com', 'select * from public.stk_docs')).length, 0);
  assert.equal((await rows('rival@example.com', 'select * from public.stk_members')).length, 1);
  assert.equal((await rows('nobody@example.com', 'select * from public.stk_members')).length, 0);
  await assert.rejects(rows('', 'select * from public.stk_docs'), /permission denied/);
  await assert.rejects(push('', {}), /permission denied/);
  await assert.rejects(push('nobody@example.com', { moves: [move()] }), /not change anything/);
});
test('tables cannot be written around the rules', async () => {
  for (const sql of [`update public.stk_members set role='owner'`, `delete from public.stk_moves`, `insert into public.stk_orgs(name) values('x')`, `update public.stk_docs set data='{}'`])
    for (const who of ['owner@example.com', 'staff@example.com']) await assert.rejects(rows(who, sql), /permission denied/, sql);
});
test('staff can move stock but not correct it, undo it or edit items', async () => {
  await push('staff@example.com', { moves: [move()] });
  await assert.rejects(push('staff@example.com', { moves: [move({ type: 'adjust' })] }), /role cannot record/);
  await assert.rejects(push('staff@example.com', { moves: [move({ rev: 'm1', qty: -5 })] }), /role cannot record/);
  await assert.rejects(push('staff@example.com', { docs: [doc('items', 'gin', { name: 'X' }, 1)] }), /role cannot change/);
  await assert.rejects(push('look@example.com', { moves: [move()] }), /not change anything/);
});
test('the server writes who did it, whatever the app says', async () => {
  const m = move({ by_name: 'Boss', by_email: 'boss@example.com' });
  await push('staff@example.com', { moves: [m] });
  const [r] = await rows('staff@example.com', `select by_name, by_email from public.stk_moves where id='${m.id}'`);
  assert.deepEqual(r, { by_name: 'Sam', by_email: 'staff@example.com' });
});
test('sending the same action twice stores it once', async () => {
  const p = { docs: [doc('items', 'rum', { name: 'Rum' })], moves: [move({ item: 'rum' })] };
  await push('boss@example.com', p); await push('boss@example.com', p);
  assert.equal((await rows('boss@example.com', `select 1 from public.stk_moves where item='rum'`)).length, 1);
  const only = { docs: [doc('items', 'tea', { name: 'Tea' })] };
  await push('boss@example.com', only); await push('boss@example.com', only);
  assert.equal((await rows('boss@example.com', `select rev from public.stk_docs where id='tea'`))[0].rev, 1);
});
test('two people changing the same thing: the second is refused, and nothing of it is stored', async () => {
  await push('boss@example.com', { docs: [doc('items', 'ale', { name: 'Ale' })] });
  await push('boss@example.com', { docs: [doc('items', 'ale', { name: 'Ale 2' }, 1)] });
  const m = move();
  await assert.rejects(push('owner@example.com', { docs: [doc('items', 'ale', { name: 'Mine' }, 1)], moves: [m] }), (e) => e.code === 'PT409');
  assert.equal((await rows('boss@example.com', `select 1 from public.stk_moves where id='${m.id}'`)).length, 0);
});
test('a movement can be undone once', async () => {
  const m = move(); await push('boss@example.com', { moves: [m] });
  await push('boss@example.com', { moves: [move({ rev: m.id, qty: -5 })] });
  await assert.rejects(push('owner@example.com', { moves: [move({ rev: m.id, qty: -5 })] }), /duplicate key/);
});
test('staff can receive an order, but not change what was ordered', async () => {
  const po = { no: 'PO-1', status: 'sent', loc: 'bar', lines: [{ item: 'gin', qty: 10, cost: 2 }] };
  await push('boss@example.com', { docs: [doc('pos', 'p1', po)] });
  const got = (l, status = 'partial') => ({ ...po, status, lines: [{ ...po.lines[0], ...l }] });
  await assert.rejects(push('staff@example.com', { docs: [doc('pos', 'p1', got({ got: 5, cost: 1 }), 1)] }), /role cannot change/);
  await assert.rejects(push('staff@example.com', { docs: [doc('pos', 'p1', got({}, 'cancelled'), 1)] }), /role cannot change/);
  await push('staff@example.com', { docs: [doc('pos', 'p1', got({ got: 5 }), 1)], moves: [move({ po: 'p1' })] });
});
test('staff can fill in a count, only a manager can finish it', async () => {
  await push('staff@example.com', { docs: [doc('counts', 'c1', { status: 'open' })] });
  await push('staff@example.com', { docs: [doc('counts', 'c1', { status: 'open', x: 1 }, 1)] });
  await assert.rejects(push('staff@example.com', { docs: [doc('counts', 'c1', { status: 'posted' }, 2)] }), /role cannot change/);
  await push('boss@example.com', { docs: [doc('counts', 'c1', { status: 'posted' }, 2)] });
  await assert.rejects(push('staff@example.com', { docs: [doc('counts', 'c1', { status: 'open' }, 3)] }), /role cannot change/);
});
test('nonsense is refused', async () => {
  for (const [o, re] of [[{ qty: 0 }, /check constraint/], [{ item: 'ghost' }, /Unknown item/], [{ type: 'steal' }, /check constraint/],
    [{ type: 'use', qty: 5 }, /direction/], [{ qty: -5 }, /direction/], [{ cost: -1 }, /check constraint/]])
    await assert.rejects(push('boss@example.com', { moves: [move(o)] }), re);
});
test('a wrong clock cannot put movements in the future', async () => {
  const m = move({ ts: '2099-01-01T00:00:00Z' }); await push('boss@example.com', { moves: [m] });
  assert.ok((await rows('boss@example.com', `select ts from public.stk_moves where id='${m.id}'`))[0].ts < new Date(Date.now() + 6e5));
});
test('team: owners only, always one owner left, nobody taken from another business', async () => {
  const set = (who, ...a) => as(who, () => db.query('select public.stk_member_set($1,$2,$3)', a));
  await assert.rejects(set('boss@example.com', 'boss@example.com', '', 'owner'), /Only an owner/);
  await assert.rejects(set('owner@example.com', 'owner@example.com', '', 'staff'), /at least one owner/);
  await assert.rejects(set('owner@example.com', 'owner@example.com', '', null), /at least one owner/);
  await assert.rejects(set('owner@example.com', 'rival@example.com', '', 'staff'), /cannot be added/);
  await set('owner@example.com', 'look@example.com', '', null);
  assert.equal((await rows('look@example.com', 'select * from public.stk_docs')).length, 0);
});
test('balance view adds up and respects the business', async () => {
  assert.ok((await rows('boss@example.com', 'select * from public.stk_balance')).length > 0);
  assert.equal((await rows('rival@example.com', 'select * from public.stk_balance')).length, 0);
});
test('a transfer must arrive: staff cannot make stock vanish or appear with half of one', async () => {
  await push('boss@example.com', { docs: [doc('locations', 'store', { name: 'Store' })] });
  const half = (loc, qty, x = {}) => move({ type: 'transfer', loc, qty, ref: 'tr', ...x });
  await assert.rejects(push('staff@example.com', { moves: [half('bar', -1)] }), /Both sides/);
  await assert.rejects(push('staff@example.com', { moves: [half('bar', -1), half('store', 2)] }), /Both sides/);
  await assert.rejects(push('staff@example.com', { moves: [half('bar', -1), half('bar', 1)] }), /Both sides/);
  await push('staff@example.com', { moves: [half('bar', -1), half('store', 1)] });
});
test('a line of a count: only while it is open, only a line that exists, only in your business', async () => {
  const line = (id, patch) => ({ docs: [{ coll: 'counts', id, patch }] });
  await push('staff@example.com', { docs: [doc('counts', 'c9', { status: 'open', lines: [{ item: 'gin', counted: null, book: null }] })] });
  await push('staff@example.com', line('c9', { line: 0, counted: 3, book: 5 }));
  assert.deepEqual((await rows('staff@example.com', `select data->'lines'->0 l from public.stk_docs where id='c9'`))[0].l, { item: 'gin', counted: 3, book: 5 });
  await assert.rejects(push('staff@example.com', line('c9', { line: 4, counted: 3, book: 5 })), /Wrong line/);
  await assert.rejects(push('staff@example.com', line('c9', { line: 0, counted: -3, book: 5 })), /Wrong line/);
  await assert.rejects(push('look@example.com', line('c9', { line: 0, counted: 1, book: 1 })), /not change anything/);
  await assert.rejects(push('rival@example.com', line('c9', { line: 0, counted: 1, book: 1 })), /already finished/);
  await assert.rejects(push('boss@example.com', { docs: [{ coll: 'items', id: 'gin', patch: { line: 0 } }] }), /already finished/);
});
