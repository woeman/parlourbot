-- Parlour Bot online leaderboards: paste this whole file into Supabase's SQL Editor and press Run.
-- Safe to run again: it replaces the functions and keeps the data.
--
-- The app talks only through the pb_* functions below. The tables themselves are locked
-- (row level security on, no policies, no grants), so the public key cannot read or change them directly.
-- A group is private to whoever holds its 6-letter code. Each player row is owned by the device that
-- made it, through a random secret only that device knows (stored here as a SHA-256 hash).

create table if not exists public.pb_groups (
  code text primary key check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  name text not null check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now()
);

create table if not exists public.pb_players (
  id uuid primary key,
  group_code text not null references public.pb_groups(code) on delete cascade,
  secret_hash text not null,
  name text not null check (char_length(name) between 1 and 24),
  colour text check (colour ~ '^#[0-9a-fA-F]{6}$'),
  avatar int check (avatar between 0 and 99),
  overall jsonb not null default '{}'::jsonb check (pg_column_size(overall) < 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pb_players_group on public.pb_players(group_code);

create table if not exists public.pb_scores (
  player_id uuid not null references public.pb_players(id) on delete cascade,
  game text not null check (game ~ '^[a-z0-9-]{1,32}$'),
  data jsonb not null check (pg_column_size(data) < 4000),
  updated_at timestamptz not null default now(),
  primary key (player_id, game)
);

alter table public.pb_groups enable row level security;
alter table public.pb_players enable row level security;
alter table public.pb_scores enable row level security;
revoke all on public.pb_groups, public.pb_players, public.pb_scores from anon, authenticated;

create or replace function public.pb_hash(p_secret text) returns text
language sql immutable as $$ select encode(sha256(convert_to(p_secret, 'UTF8')), 'hex') $$;

-- Make a new group. Returns its code.
create or replace function public.pb_create_group(p_name text) returns text
language plpgsql security definer set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  c text;
  i int;
begin
  p_name := btrim(coalesce(p_name, ''));
  if char_length(p_name) < 1 or char_length(p_name) > 40 then raise exception 'bad group name'; end if;
  loop
    c := '';
    for i in 1..6 loop c := c || substr(alphabet, 1 + floor(random() * 32)::int, 1); end loop;
    begin
      insert into pb_groups(code, name) values (c, p_name);
      return c;
    exception when unique_violation then -- try another code
    end;
  end loop;
end $$;

-- A group's name and size, or null if there is no such group.
create or replace function public.pb_group_info(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('code', g.code, 'name', g.name, 'players', (select count(*) from pb_players p where p.group_code = g.code))
  from pb_groups g where g.code = upper(btrim(p_code))
$$;

-- Join (first call) or update (later calls) this device's player in a group, with all of its scores.
-- p_games is an object: { "<game id>": { ...stats }, ... }. Games missing from it are removed.
create or replace function public.pb_push(
  p_code text, p_player uuid, p_secret text, p_name text, p_colour text, p_avatar int, p_overall jsonb, p_games jsonb
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  existing pb_players;
  k text;
  v jsonb;
begin
  p_code := upper(btrim(p_code));
  if not exists (select 1 from pb_groups where code = p_code) then raise exception 'no such group'; end if;
  if char_length(coalesce(p_secret, '')) < 20 then raise exception 'bad secret'; end if;
  if jsonb_typeof(p_games) <> 'object' or jsonb_typeof(p_overall) <> 'object' then raise exception 'bad payload'; end if;
  if (select count(*) from jsonb_object_keys(p_games)) > 80 then raise exception 'too many games'; end if;

  select * into existing from pb_players where id = p_player;
  if found then
    if existing.secret_hash <> pb_hash(p_secret) then raise exception 'not your player'; end if;
    if existing.group_code <> p_code then raise exception 'player belongs to another group'; end if;
    update pb_players set name = btrim(p_name), colour = p_colour, avatar = p_avatar, overall = p_overall, updated_at = now()
      where id = p_player;
  else
    if (select count(*) from pb_players where group_code = p_code) >= 60 then raise exception 'group is full'; end if;
    insert into pb_players(id, group_code, secret_hash, name, colour, avatar, overall)
      values (p_player, p_code, pb_hash(p_secret), btrim(p_name), p_colour, p_avatar, p_overall);
  end if;

  delete from pb_scores where player_id = p_player and not (p_games ? game);
  for k, v in select * from jsonb_each(p_games) loop
    insert into pb_scores(player_id, game, data, updated_at) values (p_player, k, v, now())
      on conflict (player_id, game) do update set data = excluded.data, updated_at = now();
  end loop;
  return jsonb_build_object('ok', true, 'at', now());
end $$;

-- Everything on a group's board: its name and every player with their scores.
create or replace function public.pb_board(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'code', g.code,
    'name', g.name,
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'colour', p.colour, 'avatar', p.avatar, 'overall', p.overall, 'updatedAt', p.updated_at,
        'games', coalesce((select jsonb_object_agg(s.game, s.data) from pb_scores s where s.player_id = p.id), '{}'::jsonb)
      ) order by p.created_at)
      from pb_players p where p.group_code = g.code
    ), '[]'::jsonb)
  )
  from pb_groups g where g.code = upper(btrim(p_code))
$$;

-- Take this device's player off the board (and delete the group once it is empty).
create or replace function public.pb_leave(p_player uuid, p_secret text) returns boolean
language plpgsql security definer set search_path = public as $$
declare gc text;
begin
  delete from pb_players where id = p_player and secret_hash = pb_hash(p_secret) returning group_code into gc;
  if gc is null then return false; end if;
  delete from pb_groups g where g.code = gc and not exists (select 1 from pb_players p where p.group_code = gc);
  return true;
end $$;

revoke all on function public.pb_hash(text) from public, anon, authenticated;
revoke all on function public.pb_create_group(text), public.pb_group_info(text), public.pb_board(text), public.pb_leave(uuid, text),
  public.pb_push(text, uuid, text, text, text, int, jsonb, jsonb) from public;
grant execute on function public.pb_create_group(text), public.pb_group_info(text), public.pb_board(text), public.pb_leave(uuid, text),
  public.pb_push(text, uuid, text, text, text, int, jsonb, jsonb) to anon, authenticated;
