-- Oneiron Vault : schéma comptes (appliqué sur le projet Supabase « oneiron-vault »).
-- Les données vivent dans le schéma privé `app` (non exposé par l'API REST), RLS activée
-- sans aucune policy. Le serveur Node passe uniquement par les fonctions RPC `public.ov_*`,
-- qui exigent le secret serveur (APP_DB_SECRET, gardé dans les variables d'env Render) :
-- la base n'en stocke que l'empreinte SHA-256.

create schema if not exists app;
revoke all on schema app from public, anon, authenticated;

create table if not exists app.config (
  k text primary key,
  v text not null
);

create table if not exists app.users (
  id uuid primary key default gen_random_uuid(),
  pseudo text not null check (char_length(pseudo) between 2 and 24),
  password_hash text not null,
  avatar_url text,
  created_at timestamptz not null default now()
);
create unique index if not exists users_pseudo_ci on app.users (lower(pseudo));

create table if not exists app.avatars (
  user_id uuid primary key references app.users(id) on delete cascade,
  mime text not null check (mime in ('image/png','image/jpeg','image/webp')),
  data bytea not null check (octet_length(data) <= 2097152),
  updated_at timestamptz not null default now()
);

alter table app.config enable row level security;
alter table app.users enable row level security;
alter table app.avatars enable row level security;
revoke all on all tables in schema app from public, anon, authenticated;

create or replace function app.check_secret(p_secret text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_secret is null or encode(extensions.digest(p_secret, 'sha256'), 'hex')
     is distinct from (select v from app.config where k = 'secret_sha256') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;
revoke all on function app.check_secret(text) from public, anon, authenticated;

create or replace function public.ov_user_create(p_secret text, p_pseudo text, p_hash text)
returns json language plpgsql security definer set search_path = '' as $$
declare r app.users;
begin
  perform app.check_secret(p_secret);
  insert into app.users (pseudo, password_hash) values (p_pseudo, p_hash) returning * into r;
  return json_build_object('id', r.id, 'pseudo', r.pseudo, 'avatar_url', r.avatar_url, 'created_at', r.created_at);
exception when unique_violation then
  return json_build_object('error', 'taken');
end $$;

create or replace function public.ov_user_by_pseudo(p_secret text, p_pseudo text)
returns json language plpgsql security definer set search_path = '' as $$
declare r app.users;
begin
  perform app.check_secret(p_secret);
  select * into r from app.users where lower(pseudo) = lower(p_pseudo);
  if not found then return null; end if;
  return json_build_object('id', r.id, 'pseudo', r.pseudo, 'password_hash', r.password_hash,
                           'avatar_url', r.avatar_url, 'created_at', r.created_at);
end $$;

create or replace function public.ov_user_by_id(p_secret text, p_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare r app.users;
begin
  perform app.check_secret(p_secret);
  select * into r from app.users where id = p_id;
  if not found then return null; end if;
  return json_build_object('id', r.id, 'pseudo', r.pseudo, 'avatar_url', r.avatar_url, 'created_at', r.created_at);
end $$;

create or replace function public.ov_user_update(p_secret text, p_id uuid, p_pseudo text, p_avatar_url text)
returns json language plpgsql security definer set search_path = '' as $$
declare r app.users;
begin
  perform app.check_secret(p_secret);
  update app.users set pseudo = coalesce(p_pseudo, pseudo), avatar_url = coalesce(p_avatar_url, avatar_url)
   where id = p_id returning * into r;
  if not found then return null; end if;
  return json_build_object('id', r.id, 'pseudo', r.pseudo, 'avatar_url', r.avatar_url, 'created_at', r.created_at);
exception when unique_violation then
  return json_build_object('error', 'taken');
end $$;

create or replace function public.ov_avatar_set(p_secret text, p_id uuid, p_mime text, p_b64 text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform app.check_secret(p_secret);
  if not exists (select 1 from app.users where id = p_id) then return false; end if;
  insert into app.avatars (user_id, mime, data, updated_at) values (p_id, p_mime, decode(p_b64, 'base64'), now())
  on conflict (user_id) do update set mime = excluded.mime, data = excluded.data, updated_at = now();
  return true;
end $$;

create or replace function public.ov_avatar_get(p_secret text, p_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare a app.avatars;
begin
  perform app.check_secret(p_secret);
  select * into a from app.avatars where user_id = p_id;
  if not found then return null; end if;
  return json_build_object('mime', a.mime, 'b64', encode(a.data, 'base64'), 'updated_at', a.updated_at);
end $$;

create or replace function public.ov_user_delete(p_secret text, p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform app.check_secret(p_secret);
  delete from app.users where id = p_id;
  return found;
end $$;

-- Seules les fonctions ov_* sont appelables via l'API (clé publishable), et uniquement avec le secret.
revoke all on function public.ov_user_create(text,text,text), public.ov_user_by_pseudo(text,text),
  public.ov_user_by_id(text,uuid), public.ov_user_update(text,uuid,text,text),
  public.ov_avatar_set(text,uuid,text,text), public.ov_avatar_get(text,uuid),
  public.ov_user_delete(text,uuid) from public, authenticated;
grant execute on function public.ov_user_create(text,text,text), public.ov_user_by_pseudo(text,text),
  public.ov_user_by_id(text,uuid), public.ov_user_update(text,uuid,text,text),
  public.ov_avatar_set(text,uuid,text,text), public.ov_avatar_get(text,uuid),
  public.ov_user_delete(text,uuid) to anon;
