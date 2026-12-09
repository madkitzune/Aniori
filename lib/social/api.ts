// Запросы к Supabase для друзей, сообщений и профиля.
// Вся проверка прав живёт в базе (RLS и security definer функции),
// здесь только тонкие обёртки с понятными русскими ошибками.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { ConversationSummary, Friendship, Message, ProfileEdit, PublicProfile, Presence } from './types'

const PROFILE_COLUMNS =
  'id, username, display_name, pronouns, avatar_url, banner_url, banner_color, accent_color, about_me, custom_status, custom_status_emoji, presence, last_seen_at, created_at'

const MESSAGE_COLUMNS = 'id, conversation_id, author_id, content, reply_to_id, created_at, edited_at'

export const PAGE_SIZE = 50

const ERRORS: Record<string, string> = {
  user_not_found: 'Пользователь с таким именем не найден. Проверьте написание.',
  cannot_add_self: 'Нельзя добавить в друзья самого себя.',
  you_blocked_user: 'Вы заблокировали этого пользователя. Сначала разблокируйте его.',
  not_friends: 'Начать переписку можно только с другом.',
  cannot_dm_self: 'Нельзя написать самому себе.',
}

export function humanError(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e)
  for (const key of Object.keys(ERRORS)) if (msg.includes(key)) return ERRORS[key]
  if (msg.includes('relation') && msg.includes('does not exist'))
    return 'Таблицы мессенджера ещё не созданы: нужно применить миграцию в Supabase.'
  if (msg.includes('Could not find the function'))
    return 'Функции мессенджера ещё не созданы: нужно применить миграцию в Supabase.'
  return 'Что-то пошло не так. Попробуйте ещё раз.'
}

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw res.error
  return res.data
}

export async function fetchProfiles(db: SupabaseClient, ids: string[]): Promise<PublicProfile[]> {
  if (!ids.length) return []
  return check(await db.from('public_profiles').select(PROFILE_COLUMNS).in('id', ids)) as PublicProfile[]
}

export async function fetchFriendships(db: SupabaseClient): Promise<Friendship[]> {
  return check(
    await db.from('friendships').select('id, requester_id, addressee_id, status, created_at').order('created_at', { ascending: false })
  ) as Friendship[]
}

export async function fetchConversations(db: SupabaseClient): Promise<ConversationSummary[]> {
  return (check(await db.rpc('my_conversations')) ?? []) as ConversationSummary[]
}

export async function sendFriendRequest(db: SupabaseClient, username: string) {
  return check(await db.rpc('send_friend_request', { target_username: username })) as
    'sent' | 'accepted' | 'already_friends' | 'already_sent'
}

export async function respondFriendRequest(db: SupabaseClient, requestId: number, accept: boolean) {
  check(await db.rpc('respond_friend_request', { request_id: requestId, accept }))
}

export async function removeFriend(db: SupabaseClient, otherId: string) {
  check(await db.rpc('remove_friend', { other: otherId }))
}

export async function blockUser(db: SupabaseClient, otherId: string) {
  check(await db.rpc('block_user', { other: otherId }))
}

export async function openDm(db: SupabaseClient, otherId: string): Promise<string> {
  return check(await db.rpc('get_or_create_dm', { other: otherId })) as string
}

export async function hideConversation(db: SupabaseClient, conversationId: string, userId: string) {
  check(await db.from('conversation_members').update({ hidden: true }).eq('conversation_id', conversationId).eq('user_id', userId))
}

export async function markRead(db: SupabaseClient, conversationId: string) {
  await db.rpc('mark_conversation_read', { conv: conversationId })
}

export async function fetchConversationMembers(db: SupabaseClient, conversationId: string): Promise<string[]> {
  const rows = check(
    await db.from('conversation_members').select('user_id').eq('conversation_id', conversationId)
  ) as { user_id: string }[]
  return rows.map(r => r.user_id)
}

/** Сообщения от новых к старым; before — id, раньше которого грузить */
export async function fetchMessages(db: SupabaseClient, conversationId: string, before?: number): Promise<Message[]> {
  let q = db.from('messages').select(MESSAGE_COLUMNS).eq('conversation_id', conversationId).order('id', { ascending: false }).limit(PAGE_SIZE)
  if (before) q = q.lt('id', before)
  const rows = check(await q) as Message[]
  return rows.reverse()
}

export async function sendMessage(db: SupabaseClient, conversationId: string, authorId: string, content: string, replyTo?: number | null) {
  return check(
    await db.from('messages')
      .insert({ conversation_id: conversationId, author_id: authorId, content, reply_to_id: replyTo ?? null })
      .select(MESSAGE_COLUMNS).single()
  ) as Message
}

export async function editMessage(db: SupabaseClient, id: number, content: string) {
  return check(await db.from('messages').update({ content }).eq('id', id).select(MESSAGE_COLUMNS).single()) as Message
}

export async function deleteMessage(db: SupabaseClient, id: number) {
  check(await db.from('messages').delete().eq('id', id))
}

export async function updateMyProfile(db: SupabaseClient, userId: string, patch: Partial<ProfileEdit & { presence: Presence }>) {
  check(await db.from('profiles').update(patch).eq('id', userId))
}

export async function touchLastSeen(db: SupabaseClient) {
  await db.rpc('touch_last_seen')
}

/** Загрузить картинку в bucket avatars, вернуть публичную ссылку */
export async function uploadImage(db: SupabaseClient, userId: string, kind: 'avatar' | 'banner', file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Можно загрузить только картинку.')
  if (file.size > 5 * 1024 * 1024) throw new Error('Картинка больше 5 МБ.')
  const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png'
  const path = `${userId}/${kind}-${Date.now()}.${ext}`
  const { error } = await db.storage.from('avatars').upload(path, file, { cacheControl: '31536000', upsert: false, contentType: file.type })
  if (error) {
    if (error.message.toLowerCase().includes('bucket')) throw new Error('Хранилище для картинок ещё не создано: нужно применить миграцию.')
    throw new Error('Не удалось загрузить картинку.')
  }
  return db.storage.from('avatars').getPublicUrl(path).data.publicUrl
}
