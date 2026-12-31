-- Stocki database. Run once in Supabase > SQL Editor. Safe to run again.
--
-- How it is protected
--   * Every row belongs to one business (org). Row Level Security shows people only their own business.
--   * Nobody can write to the tables directly. The app writes through stk_push(), which checks the person's role.
--   * Movements can be added, never changed or deleted: that is the audit trail.
--   * Access follows the email address in stk_members, so "Confirm email" MUST stay on in
--     Authentication > Sign In / Providers. Without it anyone could sign up with a colleague's address.

create table if not exists public.stk_orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  seq bigint not null default 0,          -- grows with every change, so devices can ask "what is new since N"
  created_at timestamptz not null default now()
);
create table if not exists public.stk_members (
  email text primary key check (email = lower(email) and email like '%_@_%'),
  org uuid not null references public.stk_orgs(id) on delete cascade,
  name text not null default '',
  role text not null check (role in ('owner','manager','staff','viewer')),
  created_at timestamptz not null default now()
);
create index if not exists stk_members_org on public.stk_members (org);

create table if not exists public.stk_docs (
  org uuid not null references public.stk_orgs(id) on delete cascade,
  coll text not null check (coll in ('settings','items','locations','suppliers','recipes','pos','counts')),
  id text not null check (length(id) between 1 and 80),
  data jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) < 400000),
  rev integer not null default 1,
  deleted boolean not null default false,
  seq bigint not null,
  updated_at timestamptz not null default now(),
  updated_by text not null default '',
  primary key (org, coll, id)
);
create index if not exists stk_docs_seq on public.stk_docs (org, seq);

create table if not exists public.stk_moves (
  org uuid not null references public.stk_orgs(id) on delete cascade,
  id text not null check (length(id) between 1 and 120),
  ts timestamptz not null,
  type text not null check (type in ('opening','receive','use','sale','waste','transfer','return','adjust','count')),
  item text not null,
  loc text not null,
  qty numeric(16,4) not null check (qty <> 0),
  cost numeric(16,6) check (cost >= 0),
  lot text not null default '',
  exp date,
  ref text not null,
  rev text,                                -- the movement this one cancels
  po text,
  line integer,
  reason text not null default '' check (length(reason) <= 120),
  note text not null default '' check (length(note) <= 500),
  by_name text not null default '',
  by_email text not null,                  -- written by the server, not by the app
  created_at timestamptz not null default now(),
  seq bigint not null,
  primary key (org, id)
);
create index if not exists stk_moves_seq on public.stk_moves (org, seq);
create index if not exists stk_moves_item on public.stk_moves (org, item, ts);
create unique index if not exists stk_moves_rev on public.stk_moves (org, rev) where rev is not null;   -- undo once

create or replace function public.stk_email() returns text language sql stable set search_path = '' as
$$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;
create or replace function public.stk_org() returns uuid language sql stable security definer set search_path = '' as
$$ select org from public.stk_members where email = public.stk_email() and public.stk_email() <> '' $$;
create or replace function public.stk_role() returns text language sql stable security definer set search_path = '' as
$$ select coalesce((select role from public.stk_members where email = public.stk_email() and public.stk_email() <> ''), '') $$;

alter table public.stk_orgs enable row level security;
alter table public.stk_members enable row level security;
alter table public.stk_docs enable row level security;
alter table public.stk_moves enable row level security;
revoke all on public.stk_orgs, public.stk_members, public.stk_docs, public.stk_moves from public, anon, authenticated;
grant select on public.stk_orgs, public.stk_members, public.stk_docs, public.stk_moves to authenticated;
drop policy if exists stk_read on public.stk_orgs;
create policy stk_read on public.stk_orgs for select to authenticated using (id = (select public.stk_org()));
drop policy if exists stk_read on public.stk_members;
create policy stk_read on public.stk_members for select to authenticated using (org = (select public.stk_org()));
drop policy if exists stk_read on public.stk_docs;
create policy stk_read on public.stk_docs for select to authenticated using (org = (select public.stk_org()));
drop policy if exists stk_read on public.stk_moves;
create policy stk_read on public.stk_moves for select to authenticated using (org = (select public.stk_org()));

-- An order without the parts that receiving a delivery changes.
create or replace function public.stk_po_core(d jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select (d - 'status' - 'lines' - 'rev') || jsonb_build_object('lines',
    (select jsonb_agg(l - 'got' order by n) from jsonb_array_elements(d -> 'lines') with ordinality x(l, n))) $$;

-- One saved action: all of it is stored, or none of it.
-- p = { docs: [{coll, id, base, data, deleted}], moves: [...] }. base is the version the person was looking at.
-- A line of a stock count comes as { coll: 'counts', id, patch: { line, counted, book } } instead.
create or replace function public.stk_push(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := public.stk_org(); v_role text := public.stk_role(); v_mail text := public.stk_email();
  v_boss boolean := v_role in ('owner','manager'); v_seq bigint; d jsonb; m jsonb; cur public.stk_docs;
  v_line int; v_new jsonb;
begin
  if v_org is null or v_role not in ('owner','manager','staff') then
    raise exception 'You can look, but not change anything.' using errcode = '42501'; end if;
  if jsonb_array_length(coalesce(p -> 'docs', '[]')) > 2000 or jsonb_array_length(coalesce(p -> 'moves', '[]')) > 5000 then
    raise exception 'Too much in one go.' using errcode = '22023'; end if;
  -- Locks the business row: changes get their number in the order they are stored, so no device can miss one.
  update public.stk_orgs set seq = seq + 1 where id = v_org returning seq into v_seq;

  -- The same action sent twice (the answer got lost on a bad connection) is already done.
  if jsonb_array_length(coalesce(p -> 'moves', '[]')) > 0 and not exists (
    select 1 from jsonb_array_elements(p -> 'moves') x
    where not exists (select 1 from public.stk_moves s where s.org = v_org and s.id = x ->> 'id')) then return v_seq; end if;

  for d in select * from jsonb_array_elements(coalesce(p -> 'docs', '[]')) loop
    cur := null;
    select * into cur from public.stk_docs where org = v_org and coll = d ->> 'coll' and id = d ->> 'id';
    -- One line of an open stock count. Needs no version, so several people can count together.
    if d ? 'patch' then
      v_line := (d -> 'patch' ->> 'line')::int;
      if d ->> 'coll' <> 'counts' or cur.id is null or cur.deleted or cur.data ->> 'status' is distinct from 'open' then
        raise exception 'This count is already finished.' using errcode = '22023'; end if;
      if v_line is null or v_line < 0 or cur.data -> 'lines' -> v_line is null
         or coalesce((d -> 'patch' ->> 'counted')::numeric, 0) < 0 or (d -> 'patch' ->> 'book')::numeric = 'NaN' or (d -> 'patch' ->> 'counted')::numeric = 'NaN' then
        raise exception 'Wrong line in this count.' using errcode = '22023'; end if;
      v_new := jsonb_set(cur.data, array['lines', v_line::text], (cur.data -> 'lines' -> v_line)
        || jsonb_build_object('counted', (d -> 'patch' ->> 'counted')::numeric, 'book', (d -> 'patch' ->> 'book')::numeric));
      if v_new <> cur.data then
        update public.stk_docs set data = v_new, rev = rev + 1, seq = v_seq, updated_at = now(), updated_by = v_mail
        where org = v_org and coll = 'counts' and id = cur.id;
      end if;
      continue;
    end if;
    if coalesce(cur.rev, 0) <> coalesce((d ->> 'base')::int, 0) then
      if cur.data = d -> 'data' and cur.rev = (d ->> 'base')::int + 1 and cur.updated_by = v_mail then continue; end if;  -- same change again
      raise exception 'Someone else changed this at the same time.' using errcode = 'PT409';
    end if;
    if not v_boss then
      if d ->> 'coll' = 'counts' and not coalesce((d ->> 'deleted')::boolean, false)
         and d -> 'data' ->> 'status' = 'open' and coalesce(cur.data ->> 'status', 'open') = 'open' then null;
      elsif d ->> 'coll' = 'pos' and cur.data ->> 'status' in ('sent','partial') and d -> 'data' ->> 'status' in ('sent','partial','received')
         and not coalesce((d ->> 'deleted')::boolean, false)
         and public.stk_po_core(cur.data) = public.stk_po_core(d -> 'data') then null;   -- receiving a delivery
      else raise exception 'Your role cannot change this.' using errcode = '42501'; end if;
    end if;
    insert into public.stk_docs as t (org, coll, id, data, rev, deleted, seq, updated_by)
    values (v_org, d ->> 'coll', d ->> 'id', d -> 'data', 1, coalesce((d ->> 'deleted')::boolean, false), v_seq, v_mail)
    on conflict (org, coll, id) do update set data = excluded.data, rev = t.rev + 1, deleted = excluded.deleted,
      seq = excluded.seq, updated_at = now(), updated_by = excluded.updated_by;
  end loop;

  for m in select * from jsonb_array_elements(coalesce(p -> 'moves', '[]')) loop
    if not v_boss and (m ->> 'type' not in ('receive','use','sale','waste','transfer') or nullif(m ->> 'rev', '') is not null) then
      raise exception 'Your role cannot record this.' using errcode = '42501'; end if;
    if nullif(m ->> 'rev', '') is null and (
         (m ->> 'type' in ('use','sale','waste','return') and (m ->> 'qty')::numeric > 0)
      or (m ->> 'type' in ('receive','opening') and (m ->> 'qty')::numeric < 0)) then
      raise exception 'Wrong direction for this kind of movement.' using errcode = '22023'; end if;
    if not exists (select 1 from public.stk_docs where org = v_org and coll = 'items' and id = m ->> 'item')
       or not exists (select 1 from public.stk_docs where org = v_org and coll = 'locations' and id = m ->> 'loc') then
      raise exception 'Unknown item or place.' using errcode = '23503'; end if;
    insert into public.stk_moves (org, id, ts, type, item, loc, qty, cost, lot, exp, ref, rev, po, line, reason, note, by_name, by_email, seq)
    values (v_org, m ->> 'id', least((m ->> 'ts')::timestamptz, now() + interval '5 minutes'), m ->> 'type', m ->> 'item', m ->> 'loc',
      (m ->> 'qty')::numeric, (m ->> 'cost')::numeric, coalesce(m ->> 'lot', ''), nullif(m ->> 'exp', '')::date, m ->> 'ref', nullif(m ->> 'rev', ''),
      nullif(m ->> 'po', ''), (m ->> 'line')::int, coalesce(m ->> 'reason', ''), coalesce(m ->> 'note', ''),
      coalesce((select nullif(name, '') from public.stk_members where email = v_mail), v_mail), v_mail, v_seq);
  end loop;
  -- A transfer only moves stock: what leaves one place arrives in exactly one other.
  if exists (select 1 from public.stk_moves where org = v_org and seq = v_seq and type = 'transfer' and rev is null
             group by ref, item, lot, exp having sum(qty) <> 0 or count(distinct loc) <> 2) then
    raise exception 'Both sides of a transfer must match.' using errcode = '22023'; end if;
  return v_seq;
end $$;

-- Team, owners only. A person gets access by signing up with the address that was added here.
create or replace function public.stk_member_set(p_email text, p_name text, p_role text) returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := public.stk_org(); v_mail text := lower(trim(p_email)); v_other uuid;
begin
  if public.stk_role() <> 'owner' then raise exception 'Only an owner can change the team.' using errcode = '42501'; end if;
  perform 1 from public.stk_orgs where id = v_org for update;
  select org into v_other from public.stk_members where email = v_mail;
  if v_other is not null and v_other <> v_org then raise exception 'This address cannot be added.' using errcode = '23505'; end if;
  if p_role is distinct from 'owner' and not exists (select 1 from public.stk_members where org = v_org and role = 'owner' and email <> v_mail) then
    raise exception 'A business needs at least one owner.' using errcode = '23514'; end if;
  if p_role is null then delete from public.stk_members where org = v_org and email = v_mail; return; end if;
  insert into public.stk_members (email, org, name, role) values (v_mail, v_org, left(coalesce(p_name, ''), 80), p_role)
  on conflict (email) do update set name = excluded.name, role = excluded.role;
end $$;

-- Current stock for reports and other tools.
create or replace view public.stk_balance with (security_invoker = true) as
  select org, item, loc, lot, exp, sum(qty) as qty from public.stk_moves group by org, item, loc, lot, exp having sum(qty) <> 0;
revoke all on public.stk_balance from public, anon, authenticated;
grant select on public.stk_balance to authenticated;

-- Supabase gives new functions to everyone by default: take that back, then open what the app needs.
revoke all on function public.stk_email(), public.stk_org(), public.stk_role(), public.stk_po_core(jsonb), public.stk_push(jsonb), public.stk_member_set(text, text, text) from public, anon, authenticated;
grant execute on function public.stk_email(), public.stk_org(), public.stk_role(), public.stk_push(jsonb), public.stk_member_set(text, text, text) to authenticated;
