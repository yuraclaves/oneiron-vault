-- Eorzéadle : statistiques du mode « Du jour » par compte (même schéma privé `app`, mêmes règles).
create table if not exists app.dle_stats (
  user_id uuid primary key references app.users(id) on delete cascade,
  data jsonb not null check (octet_length(data::text) <= 4096),
  updated_at timestamptz not null default now()
);
alter table app.dle_stats enable row level security;
revoke all on app.dle_stats from public, anon, authenticated;

create or replace function public.ov_dle_get(p_secret text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform app.check_secret(p_secret);
  return (select data from app.dle_stats where user_id = p_id);
end $$;

create or replace function public.ov_dle_put(p_secret text, p_id uuid, p_data jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform app.check_secret(p_secret);
  if not exists (select 1 from app.users where id = p_id) then return false; end if;
  insert into app.dle_stats (user_id, data, updated_at) values (p_id, p_data, now())
  on conflict (user_id) do update set data = excluded.data, updated_at = now();
  return true;
end $$;

revoke all on function public.ov_dle_get(text,uuid), public.ov_dle_put(text,uuid,jsonb) from public, authenticated;
grant execute on function public.ov_dle_get(text,uuid), public.ov_dle_put(text,uuid,jsonb) to anon;
