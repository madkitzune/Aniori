-- Aniori: друзья, личные сообщения и публичный профиль (в духе Discord).
-- Применить: Supabase Dashboard → SQL Editor (вставить весь файл → Run), либо `supabase db push`.
-- Миграция идемпотентна: её можно запускать повторно.
--
-- Что создаётся:
--   • новые поля профиля (отображаемое имя, аватар, баннер, цвет, «обо мне», статус);
--   • view public_profiles — безопасная публичная часть профиля для других пользователей;
--   • friendships — заявки в друзья, друзья и блокировки;
--   • conversations / conversation_members / messages — личные переписки;
--   • RPC-функции для всех действий, которые нельзя доверить клиенту;
--   • bucket «avatars» в Storage для аватаров и баннеров;
--   • включение Realtime для messages и friendships.

-- ─────────────────────────────────────────────────────────────
-- 1. Профиль: поля в духе Discord
-- ─────────────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists display_name        text not null default '',
  add column if not exists pronouns            text not null default '',
  add column if not exists avatar_url          text not null default '',
  add column if not exists banner_url          text not null default '',
  add column if not exists banner_color        text not null default '#3a3a4a',
  add column if not exists accent_color        text not null default '#8b8bf5',
  add column if not exists about_me            text not null default '',
  add column if not exists custom_status       text not null default '',
  add column if not exists custom_status_emoji text not null default '',
  -- Выбранный статус: online / idle (неактивен) / dnd (не беспокоить) / invisible
  add column if not exists presence            text not null default 'online',
  add column if not exists last_seen_at        timestamptz not null default now();

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_social_limits') then
    alter table public.profiles add constraint profiles_social_limits check (
          length(display_name) <= 32
      and length(pronouns) <= 40
      and length(avatar_url) <= 1000
      and length(banner_url) <= 1000
      and banner_color ~ '^#[0-9A-Fa-f]{6}$'
      and accent_color ~ '^#[0-9A-Fa-f]{6}$'
      and length(about_me) <= 190
      and length(custom_status) <= 128
      and length(custom_status_emoji) <= 16
      and presence in ('online', 'idle', 'dnd', 'invisible')
    );
  end if;
end $$;

-- Публичная часть профиля. config (настройки сетки, 18+ и т. п.) сюда не попадает.
-- View работает с правами владельца, поэтому обходит RLS «read own» таблицы profiles,
-- но отдаёт только безопасные колонки и только вошедшим пользователям.
-- Статус «невидимка» показывается другим как offline.
create or replace view public.public_profiles
with (security_invoker = false) as
select
  p.id,
  p.username,
  p.display_name,
  p.pronouns,
  p.avatar_url,
  p.banner_url,
  p.banner_color,
  p.accent_color,
  p.about_me,
  p.custom_status,
  p.custom_status_emoji,
  case when p.id = auth.uid() then p.presence
       when p.presence = 'invisible' then 'offline'
       else p.presence end as presence,
  p.last_seen_at,
  p.created_at
from public.profiles p;

revoke all on public.public_profiles from anon, public;
grant select on public.public_profiles to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 2. Друзья
-- ─────────────────────────────────────────────────────────────
create table if not exists public.friendships (
  id            bigint generated always as identity primary key,
  requester_id  uuid not null references public.profiles (id) on delete cascade,
  addressee_id  uuid not null references public.profiles (id) on delete cascade,
  -- pending: заявка ждёт ответа; accepted: друзья; blocked: requester заблокировал addressee
  status        text not null default 'pending' check (status in ('pending', 'accepted', 'blocked')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint friendships_not_self check (requester_id <> addressee_id)
);

-- Одна строка на пару пользователей, в каком бы порядке они ни стояли
create unique index if not exists friendships_pair_idx
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index if not exists friendships_addressee_idx on public.friendships (addressee_id);

drop trigger if exists friendships_set_updated_at on public.friendships;
create trigger friendships_set_updated_at
  before update on public.friendships
  for each row execute function public.set_updated_at();

alter table public.friendships enable row level security;

-- Читать можно только свои связи. Блокировку видит только тот, кто заблокировал.
drop policy if exists "friendships: read own" on public.friendships;
create policy "friendships: read own" on public.friendships
  for select to authenticated
  using (
    (select auth.uid()) = requester_id
    or ((select auth.uid()) = addressee_id and status <> 'blocked')
  );
-- insert / update / delete — только через функции ниже (security definer)

-- ─────────────────────────────────────────────────────────────
-- 3. Переписки и сообщения
-- ─────────────────────────────────────────────────────────────
create table if not exists public.conversations (
  id               uuid primary key default gen_random_uuid(),
  -- Для личных сообщений: «меньший_id:больший_id», чтобы у пары была ровно одна переписка
  dm_key           text unique,
  created_at       timestamptz not null default now(),
  last_message_at  timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id  uuid not null references public.conversations (id) on delete cascade,
  user_id          uuid not null references public.profiles (id) on delete cascade,
  last_read_at     timestamptz not null default now(),
  -- Скрыть переписку из списка (вернётся при новом сообщении)
  hidden           boolean not null default false,
  joined_at        timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index if not exists conversation_members_user_idx on public.conversation_members (user_id);

create table if not exists public.messages (
  id               bigint generated always as identity primary key,
  conversation_id  uuid not null references public.conversations (id) on delete cascade,
  author_id        uuid not null references public.profiles (id) on delete cascade,
  content          text not null check (length(btrim(content)) between 1 and 2000),
  reply_to_id      bigint references public.messages (id) on delete set null,
  created_at       timestamptz not null default now(),
  edited_at        timestamptz
);
create index if not exists messages_conversation_idx on public.messages (conversation_id, id desc);

-- Проверка участия без рекурсии RLS
create or replace function public.is_conversation_member(conv uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_members m
    where m.conversation_id = conv and m.user_id = auth.uid()
  );
$$;

-- Есть ли блокировка между текущим пользователем и other (в любую сторону)
create or replace function public.is_blocked_with(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'blocked'
      and least(f.requester_id, f.addressee_id) = least(auth.uid(), other)
      and greatest(f.requester_id, f.addressee_id) = greatest(auth.uid(), other)
  );
$$;

alter table public.conversations        enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages             enable row level security;

drop policy if exists "conversations: members read" on public.conversations;
create policy "conversations: members read" on public.conversations
  for select to authenticated using (public.is_conversation_member(id));

drop policy if exists "conversation_members: members read" on public.conversation_members;
create policy "conversation_members: members read" on public.conversation_members
  for select to authenticated using (public.is_conversation_member(conversation_id));

-- Своя строка участника: можно менять last_read_at и hidden
drop policy if exists "conversation_members: update own" on public.conversation_members;
create policy "conversation_members: update own" on public.conversation_members
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "messages: members read" on public.messages;
create policy "messages: members read" on public.messages
  for select to authenticated using (public.is_conversation_member(conversation_id));

-- Писать может участник, если собеседник его не заблокировал
drop policy if exists "messages: members write" on public.messages;
create policy "messages: members write" on public.messages
  for insert to authenticated
  with check (
    (select auth.uid()) = author_id
    and public.is_conversation_member(conversation_id)
    and edited_at is null
    and not exists (
      select 1 from public.conversation_members other
      where other.conversation_id = messages.conversation_id
        and other.user_id <> (select auth.uid())
        and public.is_blocked_with(other.user_id)
    )
  );

drop policy if exists "messages: author edits" on public.messages;
create policy "messages: author edits" on public.messages
  for update to authenticated
  using ((select auth.uid()) = author_id)
  with check ((select auth.uid()) = author_id);

drop policy if exists "messages: author deletes" on public.messages;
create policy "messages: author deletes" on public.messages
  for delete to authenticated
  using ((select auth.uid()) = author_id);

-- При правке можно менять только текст; edited_at ставится сам
create or replace function public.messages_before_update()
returns trigger
language plpgsql
as $$
begin
  if new.conversation_id <> old.conversation_id
     or new.author_id <> old.author_id
     or new.created_at <> old.created_at
     or new.reply_to_id is distinct from old.reply_to_id then
    raise exception 'only content can be edited';
  end if;
  if new.content <> old.content then
    new.edited_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists messages_before_update on public.messages;
create trigger messages_before_update
  before update on public.messages
  for each row execute function public.messages_before_update();

-- Новое сообщение поднимает переписку наверх и возвращает её всем, кто скрыл
create or replace function public.messages_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  update public.conversation_members set hidden = false
    where conversation_id = new.conversation_id and hidden;
  update public.conversation_members set last_read_at = new.created_at
    where conversation_id = new.conversation_id and user_id = new.author_id;
  return new;
end;
$$;

drop trigger if exists messages_after_insert on public.messages;
create trigger messages_after_insert
  after insert on public.messages
  for each row execute function public.messages_after_insert();

-- ─────────────────────────────────────────────────────────────
-- 4. RPC: действия с друзьями
-- ─────────────────────────────────────────────────────────────

-- Отправить заявку по имени пользователя. Если встречная заявка уже есть — сразу дружба.
-- Возвращает: 'sent' | 'accepted' | 'already_friends' | 'already_sent'
create or replace function public.send_friend_request(target_username text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  target uuid;
  existing public.friendships;
begin
  if me is null then raise exception 'not authenticated'; end if;

  select id into target from public.profiles where lower(username) = lower(btrim(target_username));
  if target is null then raise exception 'user_not_found'; end if;
  if target = me then raise exception 'cannot_add_self'; end if;

  select * into existing from public.friendships f
   where least(f.requester_id, f.addressee_id) = least(me, target)
     and greatest(f.requester_id, f.addressee_id) = greatest(me, target);

  if existing.id is null then
    insert into public.friendships (requester_id, addressee_id) values (me, target);
    return 'sent';
  end if;

  if existing.status = 'accepted' then return 'already_friends'; end if;
  -- Заблокированный не узнаёт о блокировке: для него это выглядит как отправленная заявка
  if existing.status = 'blocked' then
    if existing.requester_id = me then raise exception 'you_blocked_user'; end if;
    return 'sent';
  end if;
  if existing.requester_id = me then return 'already_sent'; end if;

  update public.friendships set status = 'accepted' where id = existing.id;
  return 'accepted';
end;
$$;

-- Принять или отклонить входящую заявку (отклонить = удалить строку)
create or replace function public.respond_friend_request(request_id bigint, accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if accept then
    update public.friendships set status = 'accepted'
     where id = request_id and addressee_id = auth.uid() and status = 'pending';
  else
    delete from public.friendships
     where id = request_id and addressee_id = auth.uid() and status = 'pending';
  end if;
end;
$$;

-- Удалить друга, отменить исходящую заявку или снять свою блокировку
create or replace function public.remove_friend(other uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.friendships f
   where least(f.requester_id, f.addressee_id) = least(auth.uid(), other)
     and greatest(f.requester_id, f.addressee_id) = greatest(auth.uid(), other)
     and (f.status <> 'blocked' or f.requester_id = auth.uid());
end;
$$;

-- Заблокировать пользователя (дружба и заявки при этом исчезают)
create or replace function public.block_user(other uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or other = me then raise exception 'bad request'; end if;
  delete from public.friendships f
   where least(f.requester_id, f.addressee_id) = least(me, other)
     and greatest(f.requester_id, f.addressee_id) = greatest(me, other)
     and not (f.status = 'blocked' and f.requester_id = other);
  insert into public.friendships (requester_id, addressee_id, status)
  values (me, other, 'blocked')
  on conflict do nothing;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 5. RPC: переписки
-- ─────────────────────────────────────────────────────────────

-- Открыть (или создать) личную переписку с другом
create or replace function public.get_or_create_dm(other uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  key text;
  conv uuid;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if other = me then raise exception 'cannot_dm_self'; end if;

  key := least(me, other)::text || ':' || greatest(me, other)::text;
  select id into conv from public.conversations where dm_key = key;

  if conv is null then
    -- Новую переписку можно начать только с другом
    if not exists (
      select 1 from public.friendships f
       where f.status = 'accepted'
         and least(f.requester_id, f.addressee_id) = least(me, other)
         and greatest(f.requester_id, f.addressee_id) = greatest(me, other)
    ) then
      raise exception 'not_friends';
    end if;

    insert into public.conversations (dm_key) values (key)
    on conflict (dm_key) do update set dm_key = excluded.dm_key
    returning id into conv;
    insert into public.conversation_members (conversation_id, user_id)
    values (conv, me), (conv, other)
    on conflict do nothing;
  end if;

  update public.conversation_members set hidden = false
   where conversation_id = conv and user_id = me;
  return conv;
end;
$$;

-- Список моих переписок для боковой панели: собеседник, последнее сообщение, непрочитанные
create or replace function public.my_conversations()
returns table (
  conversation_id  uuid,
  other_id         uuid,
  last_message_at  timestamptz,
  last_message     text,
  last_author_id   uuid,
  unread_count     integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id,
    o.user_id,
    c.last_message_at,
    lm.content,
    lm.author_id,
    (
      select count(*)::int from public.messages m
       where m.conversation_id = c.id
         and m.author_id <> auth.uid()
         and m.created_at > me.last_read_at
    )
  from public.conversation_members me
  join public.conversations c on c.id = me.conversation_id
  join public.conversation_members o on o.conversation_id = c.id and o.user_id <> me.user_id
  left join lateral (
    select m.content, m.author_id from public.messages m
     where m.conversation_id = c.id
     order by m.id desc limit 1
  ) lm on true
  where me.user_id = auth.uid() and not me.hidden
  order by c.last_message_at desc
  limit 100;
$$;

-- Отметить переписку прочитанной
create or replace function public.mark_conversation_read(conv uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.conversation_members set last_read_at = now()
   where conversation_id = conv and user_id = auth.uid();
$$;

-- Отметка «был в сети»
create or replace function public.touch_last_seen()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set last_seen_at = now() where id = auth.uid();
$$;

-- Функции вызывают только вошедшие пользователи
do $$
declare fn text;
begin
  foreach fn in array array[
    'public.is_conversation_member(uuid)',
    'public.is_blocked_with(uuid)',
    'public.send_friend_request(text)',
    'public.respond_friend_request(bigint, boolean)',
    'public.remove_friend(uuid)',
    'public.block_user(uuid)',
    'public.get_or_create_dm(uuid)',
    'public.my_conversations()',
    'public.mark_conversation_read(uuid)',
    'public.touch_last_seen()'
  ] loop
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end $$;

-- ─────────────────────────────────────────────────────────────
-- 6. Storage: аватары и баннеры
-- Файлы кладутся в папку с id пользователя: avatars/<uid>/avatar-123.png
-- ─────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

drop policy if exists "avatars: upload own" on storage.objects;
create policy "avatars: upload own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "avatars: update own" on storage.objects;
create policy "avatars: update own" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "avatars: delete own" on storage.objects;
create policy "avatars: delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
-- Чтение не нужно: bucket публичный, картинки открываются по прямой ссылке

-- ─────────────────────────────────────────────────────────────
-- 7. Realtime: новые сообщения и изменения в друзьях приходят сразу
-- (Realtime соблюдает RLS: каждый получает только то, что может прочитать)
-- ─────────────────────────────────────────────────────────────
alter table public.messages replica identity full;
alter table public.friendships replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
      alter publication supabase_realtime add table public.messages;
    end if;
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friendships') then
      alter publication supabase_realtime add table public.friendships;
    end if;
  end if;
end $$;
