-- Classement : événements de points (schéma privé `app`, mêmes règles que les comptes).
create table if not exists app.score_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.users(id) on delete cascade,
  game text not null check (game in ('undercover', 'dle', 'blindtest')),
  points int not null check (points > 0 and points <= 20),
  day date not null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create unique index if not exists score_events_dle_day on app.score_events (user_id, day) where game = 'dle';
create index if not exists score_events_day on app.score_events (day);
alter table app.score_events enable row level security;
revoke all on app.score_events from public, anon, authenticated;

create or replace function public.ov_score_add(p_secret text, p_id uuid, p_game text, p_points int, p_day date, p_meta jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform app.check_secret(p_secret);
  if not exists (select 1 from app.users where id = p_id) then
    return jsonb_build_object('added', false);
  end if;
  insert into app.score_events (user_id, game, points, day, meta)
    values (p_id, p_game, p_points, p_day, coalesce(p_meta, '{}'::jsonb));
  return jsonb_build_object('added', true);
exception when unique_violation then
  return jsonb_build_object('added', false);
end $$;

create or replace function public.ov_score_board(p_secret text, p_from date, p_to date)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform app.check_secret(p_secret);
  return coalesce((
    select jsonb_agg(row_to_json(t)::jsonb order by t.points desc, t.pseudo)
    from (
      select u.id, u.pseudo, u.avatar_url, sum(e.points)::int as points
      from app.score_events e
      join app.users u on u.id = e.user_id
      where (p_from is null or e.day >= p_from)
        and (p_to is null or e.day < p_to)
      group by u.id, u.pseudo, u.avatar_url
    ) t
  ), '[]'::jsonb);
end $$;

revoke all on function public.ov_score_add(text,uuid,text,int,date,jsonb), public.ov_score_board(text,date,date) from public, authenticated;
grant execute on function public.ov_score_add(text,uuid,text,int,date,jsonb), public.ov_score_board(text,date,date) to anon;
