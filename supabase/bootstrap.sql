-- Creates a business and its first owner. Change the two values, then run in the SQL Editor.
-- The owner then opens Stocki, chooses "Create my account" and uses this same address.
with o as (insert into public.stk_orgs (name) values ('My business') returning id)
insert into public.stk_members (email, org, role) select lower('owner@example.com'), id, 'owner' from o;
