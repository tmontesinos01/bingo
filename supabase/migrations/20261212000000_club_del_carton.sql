-- Club del Cartón: esquema, RLS y funciones autoritativas del juego.

create type public.game_status as enum ('lobby', 'running', 'verifying', 'claim_window', 'finished');

-- Perfiles: sólo el alias es público dentro de la sala. El email nunca se copia acá.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  alias text not null check (char_length(alias) between 2 and 24),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alias text := left(trim(coalesce(new.raw_user_meta_data ->> 'alias', '')), 24);
begin
  if char_length(v_alias) < 2 then
    v_alias := 'Jugador';
  end if;
  insert into public.profiles (id, alias) values (new.id, v_alias);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create table public.games (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host_id uuid not null references auth.users (id) on delete cascade,
  status public.game_status not null default 'lobby',
  variant smallint not null check (variant in (75, 80, 90)),
  pattern text not null,
  cards_per_player smallint not null default 1 check (cards_per_player between 1 and 3),
  marking text not null default 'manual' check (marking in ('manual', 'auto')),
  caller text not null default 'manual' check (caller in ('manual', 'auto')),
  interval_seconds smallint not null default 7 check (interval_seconds between 5 and 10),
  claim_window_seconds smallint not null default 5 check (claim_window_seconds = 5),
  round integer not null default 1,
  last_seq integer not null default 0,
  next_draw_at timestamptz,
  claim_seq integer,
  claim_window_ends_at timestamptz,
  verifying_since timestamptz,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint games_pattern_matches_variant check (
    (variant = 75 and pattern in ('row', 'column', 'diagonal', 'corners', 'x', 'l', 'full'))
    or (variant = 90 and pattern in ('row', 'two_rows', 'full'))
    or (variant = 80 and pattern in ('row', 'full'))
  )
);

create table public.game_players (
  game_id uuid not null references public.games (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  alias text not null,
  joined_at timestamptz not null default now(),
  primary key (game_id, user_id)
);
create index game_players_user_idx on public.game_players (user_id);

create table public.cards (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id) on delete cascade,
  round integer not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  position smallint not null check (position between 1 and 3),
  cells smallint[] not null,
  marked smallint[] not null default '{}',
  signature text not null,
  created_at timestamptz not null default now(),
  unique (game_id, round, signature),
  unique (game_id, round, user_id, position)
);
create index cards_user_idx on public.cards (user_id, game_id, round);

create table public.draws (
  game_id uuid not null references public.games (id) on delete cascade,
  round integer not null,
  seq integer not null check (seq > 0),
  number smallint not null check (number between 1 and 90),
  drawn_at timestamptz not null default now(),
  primary key (game_id, round, seq),
  unique (game_id, round, number)
);

create table public.claims (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id) on delete cascade,
  round integer not null,
  card_id uuid not null references public.cards (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  alias text not null,
  pattern text not null,
  ball_seq integer not null,
  status text not null default 'pending' check (status in ('pending', 'valid', 'invalid')),
  reason text,
  request_id uuid not null unique,
  card_cells smallint[] not null,
  winning_cells smallint[] not null default '{}',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index claims_one_valid_per_card on public.claims (card_id) where status = 'valid';
create unique index claims_one_pending_per_card on public.claims (card_id) where status = 'pending';
create index claims_game_round_idx on public.claims (game_id, round);

-- ---------------------------------------------------------------------------
-- RLS: lectura sólo para miembros; ninguna escritura directa desde el cliente.
-- ---------------------------------------------------------------------------

create or replace function public.is_member(p_game uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.game_players
    where game_id = p_game and user_id = (select auth.uid())
  );
$$;

alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.game_players enable row level security;
alter table public.cards enable row level security;
alter table public.draws enable row level security;
alter table public.claims enable row level security;

create policy "Cada quien ve su perfil" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "Miembros ven la partida" on public.games
  for select to authenticated using (public.is_member(id));
create policy "Miembros ven a los participantes" on public.game_players
  for select to authenticated using (public.is_member(game_id));
create policy "Cada jugador ve sus cartones" on public.cards
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Miembros ven el sorteo" on public.draws
  for select to authenticated using (public.is_member(game_id));
create policy "Miembros ven los reclamos" on public.claims
  for select to authenticated using (public.is_member(game_id));

revoke all on public.profiles, public.games, public.game_players, public.cards, public.draws, public.claims from anon;
revoke insert, update, delete, truncate on public.profiles, public.games, public.game_players, public.cards, public.draws, public.claims from authenticated;

-- ---------------------------------------------------------------------------
-- Funciones internas
-- ---------------------------------------------------------------------------

create or replace function public.generate_game_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.games where code = v_code);
  end loop;
  return v_code;
end;
$$;

-- Saca una bola aleatoria entre las que faltan. El llamador ya tiene la fila de la partida bloqueada.
create or replace function public._draw_next(p_game uuid)
returns smallint
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games;
  v_number smallint;
begin
  select * into g from public.games where id = p_game;
  select s::smallint into v_number
  from generate_series(1, g.variant) as s
  where not exists (
    select 1 from public.draws d
    where d.game_id = p_game and d.round = g.round and d.number = s
  )
  order by random()
  limit 1;

  if v_number is null then
    update public.games set next_draw_at = null, updated_at = now() where id = p_game;
    return null;
  end if;

  insert into public.draws (game_id, round, seq, number)
  values (p_game, g.round, g.last_seq + 1, v_number);

  update public.games
  set last_seq = last_seq + 1,
      next_draw_at = case when caller = 'auto' then now() + make_interval(secs => interval_seconds) else null end,
      updated_at = now()
  where id = p_game;

  return v_number;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs para usuarios autenticados
-- ---------------------------------------------------------------------------

create or replace function public.create_game(
  p_variant smallint,
  p_pattern text,
  p_cards_per_player smallint,
  p_marking text,
  p_caller text,
  p_interval_seconds smallint
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_alias text;
  v_game public.games;
begin
  if v_uid is null then
    raise exception 'Tenés que iniciar sesión.';
  end if;
  select alias into v_alias from public.profiles where id = v_uid;
  if v_alias is null then
    raise exception 'No encontramos tu perfil.';
  end if;

  insert into public.games (code, host_id, variant, pattern, cards_per_player, marking, caller, interval_seconds)
  values (public.generate_game_code(), v_uid, p_variant, p_pattern, p_cards_per_player, p_marking, p_caller, p_interval_seconds)
  returning * into v_game;

  insert into public.game_players (game_id, user_id, alias) values (v_game.id, v_uid, v_alias);
  return v_game.code;
end;
$$;

create or replace function public.join_game(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_alias text;
  g public.games;
begin
  if v_uid is null then
    raise exception 'Tenés que iniciar sesión.';
  end if;

  select * into g from public.games where code = upper(trim(p_code)) for update;
  if not found then
    raise exception 'No encontramos una partida con ese código.';
  end if;

  if exists (select 1 from public.game_players where game_id = g.id and user_id = v_uid) then
    return g.code;
  end if;

  if g.status <> 'lobby' then
    raise exception 'Esa partida ya empezó y el ingreso está cerrado.';
  end if;

  if (select count(*) from public.game_players where game_id = g.id) >= 30 then
    raise exception 'La mesa está llena (máximo 30 personas).';
  end if;

  select alias into v_alias from public.profiles where id = v_uid;
  insert into public.game_players (game_id, user_id, alias) values (g.id, v_uid, coalesce(v_alias, 'Jugador'));
  return g.code;
end;
$$;

create or replace function public.update_game_settings(
  p_game uuid,
  p_variant smallint,
  p_pattern text,
  p_cards_per_player smallint,
  p_marking text,
  p_caller text,
  p_interval_seconds smallint
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games;
begin
  select * into g from public.games where id = p_game for update;
  if not found or g.host_id <> auth.uid() then
    raise exception 'Sólo quien creó la sala puede cambiar las reglas.';
  end if;
  if g.status <> 'lobby' then
    raise exception 'La partida ya empezó: las reglas quedaron fijas.';
  end if;

  update public.games
  set variant = p_variant,
      pattern = p_pattern,
      cards_per_player = p_cards_per_player,
      marking = p_marking,
      caller = p_caller,
      interval_seconds = p_interval_seconds,
      updated_at = now()
  where id = p_game;
end;
$$;

create or replace function public.draw_ball(p_game uuid, p_expected_seq integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games;
begin
  select * into g from public.games where id = p_game for update;
  if not found or not public.is_member(p_game) then
    raise exception 'No encontramos esa partida.';
  end if;
  if g.host_id <> auth.uid() then
    raise exception 'Sólo quien creó la sala puede sacar bolas.';
  end if;
  if g.caller <> 'manual' then
    raise exception 'En esta partida el cantador es automático.';
  end if;
  if g.status in ('verifying', 'claim_window') then
    raise exception 'Hay un reclamo en revisión: el cantador está en pausa.';
  end if;
  if g.status <> 'running' then
    raise exception 'La partida no está en juego.';
  end if;
  -- Doble toque: si la secuencia ya avanzó, no sacamos otra bola.
  if g.last_seq <> p_expected_seq then
    return g.last_seq;
  end if;

  perform public._draw_next(p_game);
  select last_seq into g.last_seq from public.games where id = p_game;
  return g.last_seq;
end;
$$;

-- Lo llaman los clientes de los miembros. La base decide si corresponde avanzar.
create or replace function public.tick_game(p_game uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games;
begin
  if not public.is_member(p_game) then
    raise exception 'No encontramos esa partida.';
  end if;

  select * into g from public.games where id = p_game for update skip locked;
  if not found then
    return null;
  end if;

  if g.status = 'running' and g.caller = 'auto' and g.next_draw_at is not null and g.next_draw_at <= now() then
    perform public._draw_next(p_game);
  elsif g.status = 'verifying' and g.verifying_since < now() - interval '30 seconds' then
    -- Una verificación que quedó colgada no puede trabar la partida.
    update public.claims
    set status = 'invalid', reason = 'No pudimos verificar el reclamo a tiempo. Probá de nuevo.', resolved_at = now()
    where game_id = p_game and round = g.round and status = 'pending';
    if exists (select 1 from public.claims where game_id = p_game and round = g.round and status = 'valid') then
      update public.games
      set status = 'claim_window', claim_window_ends_at = now() + make_interval(secs => claim_window_seconds),
          verifying_since = null, updated_at = now()
      where id = p_game;
    else
      update public.games
      set status = 'running', claim_seq = null, verifying_since = null,
          next_draw_at = case when caller = 'auto' then now() + make_interval(secs => interval_seconds) else null end,
          updated_at = now()
      where id = p_game;
    end if;
  elsif g.status = 'claim_window' and g.claim_window_ends_at <= now()
    and not exists (select 1 from public.claims where game_id = p_game and round = g.round and status = 'pending') then
    update public.games
    set status = 'finished', finished_at = now(), next_draw_at = null, updated_at = now()
    where id = p_game;
  end if;

  select status::text into g.status from public.games where id = p_game;
  return g.status::text;
end;
$$;

create or replace function public.toggle_mark(p_card uuid, p_number smallint)
returns smallint[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.cards;
  g public.games;
  v_marked smallint[];
begin
  select * into c from public.cards where id = p_card for update;
  if not found or c.user_id <> auth.uid() then
    raise exception 'Ese cartón no es tuyo.';
  end if;
  select * into g from public.games where id = c.game_id;
  if c.round <> g.round then
    raise exception 'Ese cartón es de una ronda anterior.';
  end if;
  if g.marking <> 'manual' then
    raise exception 'En esta partida las fichas se marcan solas.';
  end if;
  if g.status not in ('running', 'verifying', 'claim_window') then
    raise exception 'La partida no está en juego.';
  end if;
  if p_number <= 0 or not (p_number = any (c.cells)) then
    raise exception 'Ese número no está en tu cartón.';
  end if;

  if p_number = any (c.marked) then
    v_marked := array_remove(c.marked, p_number);
  else
    if not exists (
      select 1 from public.draws where game_id = c.game_id and round = c.round and number = p_number
    ) then
      raise exception 'Ese número todavía no salió.';
    end if;
    v_marked := array_append(c.marked, p_number);
  end if;

  update public.cards set marked = v_marked where id = p_card;
  return v_marked;
end;
$$;

create or replace function public.rematch(p_game uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games;
begin
  select * into g from public.games where id = p_game for update;
  if not found or g.host_id <> auth.uid() then
    raise exception 'Sólo quien creó la sala puede armar la revancha.';
  end if;
  if g.status <> 'finished' then
    raise exception 'La partida todavía no terminó.';
  end if;

  update public.games
  set status = 'lobby',
      round = round + 1,
      last_seq = 0,
      next_draw_at = null,
      claim_seq = null,
      claim_window_ends_at = null,
      verifying_since = null,
      started_at = null,
      finished_at = null,
      updated_at = now()
  where id = p_game;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs sólo para el servidor (service_role). Las llaman Server Actions que ya
-- autenticaron al usuario; p_actor es el usuario verificado.
-- ---------------------------------------------------------------------------

create or replace function public.start_round(p_game uuid, p_actor uuid, p_cards jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games;
begin
  select * into g from public.games where id = p_game for update;
  if not found or g.host_id <> p_actor then
    raise exception 'Sólo quien creó la sala puede empezar la partida.';
  end if;
  if g.status <> 'lobby' then
    raise exception 'La partida ya empezó.';
  end if;

  insert into public.cards (game_id, round, user_id, position, cells, signature)
  select
    p_game,
    g.round,
    (c ->> 'user_id')::uuid,
    (c ->> 'position')::smallint,
    array(
      select e::smallint
      from jsonb_array_elements_text(c -> 'cells') with ordinality as t(e, i)
      order by i
    ),
    c ->> 'signature'
  from jsonb_array_elements(p_cards) as c;

  -- Cada participante tiene exactamente cards_per_player cartones; nadie de afuera.
  if exists (
    select 1 from public.game_players p
    where p.game_id = p_game
      and (select count(*) from public.cards k where k.game_id = p_game and k.round = g.round and k.user_id = p.user_id) <> g.cards_per_player
  ) or exists (
    select 1 from public.cards k
    where k.game_id = p_game and k.round = g.round
      and not exists (select 1 from public.game_players p where p.game_id = p_game and p.user_id = k.user_id)
  ) then
    raise exception 'La lista de participantes cambió. Probá empezar de nuevo.';
  end if;

  update public.games
  set status = 'running',
      started_at = now(),
      last_seq = 0,
      claim_seq = null,
      claim_window_ends_at = null,
      verifying_since = null,
      next_draw_at = case when caller = 'auto' then now() + make_interval(secs => interval_seconds) else null end,
      updated_at = now()
  where id = p_game;
end;
$$;

create or replace function public.begin_claim(p_actor uuid, p_card uuid, p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.cards;
  g public.games;
  v_existing public.claims;
  v_claim_id uuid;
  v_alias text;
begin
  select * into c from public.cards where id = p_card;
  if not found or c.user_id <> p_actor then
    raise exception 'Ese cartón no es tuyo.';
  end if;

  select * into g from public.games where id = c.game_id for update;

  select * into v_existing from public.claims where request_id = p_request_id;
  if found then
    return jsonb_build_object('claim_id', v_existing.id, 'duplicate', true, 'status', v_existing.status, 'reason', v_existing.reason);
  end if;

  if c.round <> g.round then
    raise exception 'Ese cartón es de una ronda anterior.';
  end if;
  if g.status not in ('running', 'verifying', 'claim_window') then
    raise exception 'No hay un sorteo en curso para reclamar.';
  end if;

  select * into v_existing from public.claims where card_id = p_card and status in ('pending', 'valid') limit 1;
  if found then
    return jsonb_build_object('claim_id', v_existing.id, 'duplicate', true, 'status', v_existing.status, 'reason', v_existing.reason);
  end if;

  if g.status = 'running' then
    if g.last_seq = 0 then
      raise exception 'Todavía no salió ninguna bola.';
    end if;
    update public.games
    set status = 'verifying', claim_seq = last_seq, verifying_since = now(), next_draw_at = null, updated_at = now()
    where id = g.id;
    g.claim_seq := g.last_seq;
  end if;

  select alias into v_alias from public.game_players where game_id = g.id and user_id = p_actor;

  insert into public.claims (game_id, round, card_id, user_id, alias, pattern, ball_seq, request_id, card_cells)
  values (g.id, g.round, c.id, p_actor, coalesce(v_alias, 'Jugador'), g.pattern, g.claim_seq, p_request_id, c.cells)
  returning id into v_claim_id;

  return jsonb_build_object(
    'claim_id', v_claim_id,
    'duplicate', false,
    'variant', g.variant,
    'pattern', g.pattern,
    'marking', g.marking,
    'ball_seq', g.claim_seq,
    'cells', to_jsonb(c.cells),
    'marked', to_jsonb(c.marked),
    'drawn', coalesce((
      select jsonb_agg(d.number order by d.seq)
      from public.draws d
      where d.game_id = g.id and d.round = g.round and d.seq <= g.claim_seq
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.resolve_claim(p_claim uuid, p_valid boolean, p_reason text, p_winning_cells smallint[])
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  k public.claims;
  g public.games;
begin
  select * into k from public.claims where id = p_claim;
  if not found then
    raise exception 'No encontramos el reclamo.';
  end if;
  select * into g from public.games where id = k.game_id for update;
  select * into k from public.claims where id = p_claim for update;
  if k.status <> 'pending' then
    return k.status;
  end if;

  update public.claims
  set status = case when p_valid then 'valid' else 'invalid' end,
      reason = p_reason,
      winning_cells = coalesce(p_winning_cells, '{}'),
      resolved_at = now()
  where id = p_claim;

  if p_valid and g.status = 'verifying' then
    update public.games
    set status = 'claim_window',
        claim_window_ends_at = now() + make_interval(secs => claim_window_seconds),
        verifying_since = null,
        updated_at = now()
    where id = g.id;
  elsif not p_valid and g.status = 'verifying' and not exists (
    select 1 from public.claims
    where game_id = g.id and round = g.round and status in ('pending', 'valid')
  ) then
    update public.games
    set status = 'running',
        claim_seq = null,
        verifying_since = null,
        next_draw_at = case when caller = 'auto' then now() + make_interval(secs => interval_seconds) else null end,
        updated_at = now()
    where id = g.id;
  end if;

  return case when p_valid then 'valid' else 'invalid' end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos de ejecución
-- ---------------------------------------------------------------------------

revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.create_game(smallint, text, smallint, text, text, smallint) to authenticated;
grant execute on function public.join_game(text) to authenticated;
grant execute on function public.update_game_settings(uuid, smallint, text, smallint, text, text, smallint) to authenticated;
grant execute on function public.draw_ball(uuid, integer) to authenticated;
grant execute on function public.tick_game(uuid) to authenticated;
grant execute on function public.toggle_mark(uuid, smallint) to authenticated;
grant execute on function public.rematch(uuid) to authenticated;

grant execute on function public.start_round(uuid, uuid, jsonb) to service_role;
grant execute on function public.begin_claim(uuid, uuid, uuid) to service_role;
grant execute on function public.resolve_claim(uuid, boolean, text, smallint[]) to service_role;

-- ---------------------------------------------------------------------------
-- Realtime (respeta RLS)
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.games, public.game_players, public.cards, public.draws, public.claims;
