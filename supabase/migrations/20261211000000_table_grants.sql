-- Aniori: права доступа для вошедших пользователей к таблицам.
-- В этом проекте Supabase таблицы, созданные через SQL, не получают права
-- для роли authenticated автоматически. Без них сайт не может читать и писать
-- профиль, историю, закладки, друзей и сообщения (ошибка «permission denied»).
-- Какие именно строки доступны, по-прежнему решают политики RLS.
-- Миграция идемпотентна: её можно запускать повторно.

grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.watch_history to authenticated;
grant select, insert, update, delete on public.bookmarks to authenticated;

grant select on public.friendships to authenticated;
grant select on public.conversations to authenticated;
grant select, update on public.conversation_members to authenticated;
grant select, insert, update, delete on public.messages to authenticated;
