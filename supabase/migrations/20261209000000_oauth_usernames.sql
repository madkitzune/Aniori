-- Имя пользователя при входе через Google / Discord.
-- У OAuth-пользователей нет поля username в metadata, поэтому перебираем
-- user_name (Discord), preferred_username, name, full_name и часть email до @.
-- Кириллица и пробелы удаляются; если ничего не осталось, используется 'user'.
-- Миграция идемпотентна: она только заменяет функцию handle_new_user.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  raw text;
  base text := null;
  candidate text;
begin
  foreach raw in array array[
    meta ->> 'username',
    meta ->> 'user_name',
    meta ->> 'preferred_username',
    meta ->> 'name',
    meta ->> 'full_name',
    split_part(coalesce(new.email, ''), '@', 1)
  ] loop
    candidate := left(regexp_replace(coalesce(raw, ''), '[^A-Za-z0-9_]', '', 'g'), 24);
    if length(candidate) >= 3 then
      base := candidate;
      exit;
    end if;
  end loop;
  base := coalesce(base, 'user');

  begin
    insert into public.profiles (id, username) values (new.id, base);
  exception when unique_violation then
    insert into public.profiles (id, username)
    values (new.id, base || '_' || substr(replace(new.id::text, '-', ''), 1, 6))
    on conflict (id) do nothing;
  end;

  return new;
end;
$$;
