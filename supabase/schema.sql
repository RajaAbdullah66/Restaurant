create table if not exists public.restaurant_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'cashier')),
  created_at timestamptz not null default now()
);

alter table public.restaurant_members
  drop constraint if exists restaurant_members_role_check;
alter table public.restaurant_members
  add constraint restaurant_members_role_check
  check (role in ('owner', 'cashier'));

create table if not exists public.restaurant_snapshots (
  id smallint primary key check (id = 1),
  revision bigint not null check (revision >= 1),
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object'
    and payload ? 'restaurantData'
    and payload ? 'inventory'
  ),
  updated_at timestamptz not null default now()
);

alter table public.restaurant_members enable row level security;
alter table public.restaurant_snapshots enable row level security;

create or replace function public.is_restaurant_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.restaurant_members
    where user_id = auth.uid()
  );
$$;

revoke all on function public.is_restaurant_member() from public;
grant execute on function public.is_restaurant_member() to authenticated;

grant select on table public.restaurant_members to authenticated;
grant select, insert, update on table public.restaurant_snapshots to authenticated;

drop policy if exists "Members can read their own membership" on public.restaurant_members;
create policy "Members can read their own membership"
  on public.restaurant_members
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Restaurant members can read the snapshot" on public.restaurant_snapshots;
create policy "Restaurant members can read the snapshot"
  on public.restaurant_snapshots
  for select
  to authenticated
  using ((select public.is_restaurant_member()));

drop policy if exists "Restaurant members can create the snapshot" on public.restaurant_snapshots;
create policy "Restaurant members can create the snapshot"
  on public.restaurant_snapshots
  for insert
  to authenticated
  with check ((select public.is_restaurant_member()));

drop policy if exists "Restaurant members can update the snapshot" on public.restaurant_snapshots;
create policy "Restaurant members can update the snapshot"
  on public.restaurant_snapshots
  for update
  to authenticated
  using ((select public.is_restaurant_member()))
  with check ((select public.is_restaurant_member()));
