-- Le Koup'Faim : schéma de la base (commandes + réglages)
create extension if not exists pgcrypto;

create table if not exists public.orders (
  id            uuid primary key default gen_random_uuid(),
  num           text unique not null,
  token         uuid unique not null default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  status        text not null default 'recue'
                check (status in ('attente_paiement','recue','preparation','prete','livraison','terminee','annulee')),
  mode          text not null check (mode in ('collect','delivery')),
  when_label    text not null,
  pre           boolean not null default false,
  name          text not null,
  tel           text not null,
  email         text not null,
  address       text not null default '',
  zone          text not null default '',
  note          text not null default '',
  pay           text not null check (pay in ('cb','boutique')),
  paid          boolean not null default false,
  lines         jsonb not null,
  subtotal      numeric(8,2) not null,
  service       numeric(8,2) not null,
  discount      numeric(8,2) not null default 0,
  delivery_fee  numeric(8,2) not null default 0,
  total         numeric(8,2) not null,
  stripe_session text
);
create index if not exists orders_created_idx on public.orders (created_at desc);

create table if not exists public.settings (
  key   text primary key,
  value jsonb not null
);
insert into public.settings (key, value) values ('delays', '{"collect":20,"delivery":45}')
on conflict (key) do nothing;

-- Comptes autorisés à l'écran cuisine (ajoutés à la main)
create table if not exists public.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  label   text not null default 'cuisine'
);
alter table public.staff enable row level security;
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where user_id = auth.uid());
$$;
revoke all on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

alter table public.orders   enable row level security;
alter table public.settings enable row level security;

-- Commandes : jamais lisibles par le public. Seuls les comptes de la table staff lit et fait avancer.
-- Les créations passent par le serveur (/api/order) avec la clé service_role.
drop policy if exists "cuisine lit" on public.orders;
create policy "cuisine lit" on public.orders for select to authenticated using (public.is_staff());
drop policy if exists "cuisine modifie" on public.orders;
create policy "cuisine modifie" on public.orders for update to authenticated using (public.is_staff()) with check (public.is_staff());

-- Réglages (délais) : lisibles par tous, modifiables par la cuisine.
drop policy if exists "lecture publique" on public.settings;
create policy "lecture publique" on public.settings for select to anon, authenticated using (true);
drop policy if exists "cuisine modifie" on public.settings;
create policy "cuisine modifie" on public.settings for update to authenticated using (public.is_staff()) with check (public.is_staff());

grant select on public.settings to anon, authenticated;
grant update on public.settings to authenticated;
grant select, update on public.orders to authenticated;
grant all on public.orders, public.settings to service_role;

-- La cuisine ne peut changer que le statut (et le paiement encaissé)
revoke update on public.orders from authenticated;
grant update (status, paid) on public.orders to authenticated;

-- Temps réel pour l'écran cuisine
do $$ begin
  alter publication supabase_realtime add table public.orders;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.settings;
exception when duplicate_object then null; end $$;

-- Le compte cuisine@lekoupfaim.fr est autorisé sur l'écran cuisine dès sa création
create or replace function public.add_kitchen_staff() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email = 'cuisine@lekoupfaim.fr' then
    insert into public.staff (user_id, label) values (new.id, 'cuisine') on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists on_kitchen_user on auth.users;
create trigger on_kitchen_user after insert on auth.users for each row execute function public.add_kitchen_staff();
revoke all on function public.add_kitchen_staff() from public, anon, authenticated;

-- Anti fausses commandes : clients bloqués, IP pseudonymisée, contrôles serveur
alter table public.orders add column if not exists ip text not null default '';
create index if not exists orders_tel_idx on public.orders (tel);
create index if not exists orders_ip_idx on public.orders (ip);

create table if not exists public.blocked (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  tel        text not null default '',
  email      text not null default '',
  num        text not null default '',
  reason     text not null default 'fausse commande'
);
alter table public.blocked enable row level security;
drop policy if exists "cuisine lit" on public.blocked;
create policy "cuisine lit" on public.blocked for select to authenticated using (public.is_staff());
grant select on public.blocked to authenticated;
grant all on public.blocked to service_role;

-- Contrôle appelé par le serveur avant chaque commande
create or replace function public.order_guard(p_tel text, p_email text, p_ip text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'blocked', exists (select 1 from blocked b where (b.tel <> '' and b.tel = p_tel) or (b.email <> '' and b.email = lower(p_email))),
    'active', (select count(*) from orders o where o.pay = 'boutique' and o.status in ('recue','preparation','prete','livraison')
                 and o.created_at > now() - interval '4 hours'
                 and (o.tel = p_tel or lower(o.email) = lower(p_email) or (p_ip <> '' and o.ip = p_ip))),
    'recent', (select count(*) from orders o where p_ip <> '' and o.ip = p_ip and o.created_at > now() - interval '1 hour')
  );
$$;
revoke all on function public.order_guard(text, text, text) from public, anon, authenticated;
grant execute on function public.order_guard(text, text, text) to service_role;

-- Bouton « Fausse commande » de l'écran cuisine : annule et bloque le téléphone + l'e-mail
create or replace function public.report_fake(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  if not public.is_staff() then raise exception 'Accès refusé'; end if;
  select * into o from public.orders where id = p_order;
  if not found then raise exception 'Commande introuvable'; end if;
  insert into public.blocked (tel, email, num) values (o.tel, lower(o.email), o.num);
  update public.orders set status = 'annulee' where id = p_order;
end $$;
revoke all on function public.report_fake(uuid) from public, anon;
grant execute on function public.report_fake(uuid) to authenticated;

alter table public.orders add column if not exists pay_with text not null default '';

-- ===== Roue des récompenses : 1 tour par appareil, lot offert avec un plat (déc. 2026) =====
alter table orders add column if not exists reward_code text;
alter table orders add column if not exists reward_label text;
create table if not exists rewards (
  code text primary key, prize text not null, label text not null, slice smallint not null, ip text,
  created_at timestamptz not null default now(), expires_at timestamptz not null,
  used_order uuid references orders(id) on delete set null, used_at timestamptz
);
create index if not exists rewards_ip_idx on rewards (ip, created_at);
create index if not exists orders_tel_reward_idx on orders (tel) where reward_code is not null;
alter table rewards enable row level security;
revoke all on rewards from anon, authenticated;
grant select, insert, update, delete on rewards to service_role;

-- ===== Validation des commandes par la cuisine (déc. 2026) =====
-- a_valider : la commande attend « Accepter » / « Refuser » sur l'écran cuisine ; refusee : refusée par la cuisine
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status in ('attente_paiement','a_valider','recue','preparation','prete','livraison','terminee','annulee','refusee'));
alter table public.orders alter column status set default 'a_valider';
grant select on public.staff to service_role;
create or replace function public.order_guard(p_tel text, p_email text, p_ip text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'blocked', exists (select 1 from blocked b where (b.tel <> '' and b.tel = p_tel) or (b.email <> '' and b.email = lower(p_email))),
    'active', (select count(*) from orders o where o.pay = 'boutique' and o.status in ('a_valider','recue','preparation','prete','livraison')
                 and o.created_at > now() - interval '4 hours'
                 and (o.tel = p_tel or lower(o.email) = lower(p_email) or (p_ip <> '' and o.ip = p_ip))),
    'recent', (select count(*) from orders o where p_ip <> '' and o.ip = p_ip and o.created_at > now() - interval '1 hour')
  );
$$;
