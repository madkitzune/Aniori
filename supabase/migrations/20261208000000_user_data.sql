-- Aniori: данные пользователя (профиль, история просмотров, закладки).
-- Применить: Supabase Dashboard → SQL Editor, либо `supabase db push`.
-- Миграция идемпотентна: её можно запускать повторно.

-- ─────────────────────────────────────────────────────────────
-- profiles: одна строка на пользователя auth.users
-- ─────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  username    text not null,
  -- Конфиг кастомизации профиля (ProfileConfig из lib/profile-config.ts)
  config      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[A-Za-z0-9_]{3,32}$'),
  constraint profiles_config_is_object check (jsonb_typeof(config) = 'object'),
  constraint profiles_config_size check (pg_column_size(config) <= 32768)
);

create unique index if not exists profiles_username_lower_idx
  on public.profiles (lower(username));

-- updated_at обновляется автоматически
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Профиль создаётся сам при регистрации.
-- username берётся из metadata (поле username формы регистрации);
-- если он занят или некорректен, добавляется суффикс из id.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  base text;
  candidate text;
begin
  base := regexp_replace(
    coalesce(new.raw_user_meta_data ->> 'username', split_part(new.email, '@', 1), 'user'),
    '[^A-Za-z0-9_]', '', 'g'
  );
  if length(base) < 3 then
    base := 'user';
  end if;
  base := left(base, 24);
  candidate := base;

  begin
    insert into public.profiles (id, username) values (new.id, candidate);
  exception when unique_violation then
    candidate := base || '_' || substr(replace(new.id::text, '-', ''), 1, 6);
    insert into public.profiles (id, username) values (new.id, candidate)
    on conflict (id) do nothing;
  end;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Профили для пользователей, зарегистрированных до этой миграции
insert into public.profiles (id, username)
select
  u.id,
  left(
    coalesce(
      nullif(regexp_replace(coalesce(u.raw_user_meta_data ->> 'username', ''), '[^A-Za-z0-9_]', '', 'g'), ''),
      'user'
    ),
    24
  ) || '_' || substr(replace(u.id::text, '-', ''), 1, 6)
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);

-- ─────────────────────────────────────────────────────────────
-- watch_history: последний просмотр каждого тайтла
-- ─────────────────────────────────────────────────────────────
create table if not exists public.watch_history (
  user_id     uuid not null references auth.users (id) on delete cascade,
  anime_id    text not null check (length(anime_id) between 1 and 128),
  title       text not null default '' check (length(title) <= 300),
  title_ru    text not null default '' check (length(title_ru) <= 300),
  cover       text not null default '' check (length(cover) <= 1000),
  watched_at  timestamptz not null default now(),
  primary key (user_id, anime_id)
);

create index if not exists watch_history_user_recent_idx
  on public.watch_history (user_id, watched_at desc);

-- ─────────────────────────────────────────────────────────────
-- bookmarks: список «Смотреть позже»
-- ─────────────────────────────────────────────────────────────
create table if not exists public.bookmarks (
  user_id     uuid not null references auth.users (id) on delete cascade,
  anime_id    text not null check (length(anime_id) between 1 and 128),
  created_at  timestamptz not null default now(),
  primary key (user_id, anime_id)
);

-- ─────────────────────────────────────────────────────────────
-- Row Level Security: каждый видит и меняет только свои строки
-- ─────────────────────────────────────────────────────────────
alter table public.profiles      enable row level security;
alter table public.watch_history enable row level security;
alter table public.bookmarks     enable row level security;

drop policy if exists "profiles: read own"   on public.profiles;
drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: read own" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "profiles: update own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);
-- insert делает только триггер handle_new_user, delete идёт каскадом от auth.users

drop policy if exists "watch_history: own rows" on public.watch_history;
create policy "watch_history: own rows" on public.watch_history
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "bookmarks: own rows" on public.bookmarks;
create policy "bookmarks: own rows" on public.bookmarks
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
