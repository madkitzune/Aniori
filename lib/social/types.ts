// Типы для друзей, личных сообщений и публичного профиля.
// Соответствуют supabase/migrations/20261210000000_social.sql

export type Presence = 'online' | 'idle' | 'dnd' | 'invisible'
/** Как статус видят другие: невидимка выглядит как offline */
export type VisiblePresence = Exclude<Presence, 'invisible'> | 'offline'

export interface PublicProfile {
  id: string
  username: string
  display_name: string
  pronouns: string
  avatar_url: string
  banner_url: string
  banner_color: string
  accent_color: string
  about_me: string
  custom_status: string
  custom_status_emoji: string
  presence: Presence | 'offline'
  last_seen_at: string
  created_at: string
}

export type FriendshipStatus = 'pending' | 'accepted' | 'blocked'

export interface Friendship {
  id: number
  requester_id: string
  addressee_id: string
  status: FriendshipStatus
  created_at: string
}

export interface ConversationSummary {
  conversation_id: string
  other_id: string
  last_message_at: string
  last_message: string | null
  last_author_id: string | null
  unread_count: number
}

export interface Message {
  id: number
  conversation_id: string
  author_id: string
  content: string
  reply_to_id: number | null
  created_at: string
  edited_at: string | null
  /** Локальное сообщение, ещё не подтверждённое сервером */
  pending?: boolean
  failed?: boolean
  tempId?: string
}

/** Поля профиля, которые пользователь меняет в настройках */
export type ProfileEdit = Pick<
  PublicProfile,
  | 'display_name' | 'pronouns' | 'avatar_url' | 'banner_url'
  | 'banner_color' | 'accent_color' | 'about_me'
  | 'custom_status' | 'custom_status_emoji'
>

export const PRESENCE_META: Record<VisiblePresence | 'invisible', { label: string; color: string; hint?: string }> = {
  online:    { label: 'В сети',        color: '#3fbf7f' },
  idle:      { label: 'Неактивен',     color: '#f0b232' },
  dnd:       { label: 'Не беспокоить', color: '#e5484d', hint: 'Уведомления не будут показываться' },
  invisible: { label: 'Невидимка',     color: '#7a7a85', hint: 'Вы будете выглядеть как не в сети, но сможете пользоваться всем' },
  offline:   { label: 'Не в сети',     color: '#5a5a63' },
}

export const LIMITS = {
  displayName: 32,
  pronouns: 40,
  aboutMe: 190,
  customStatus: 128,
  message: 2000,
} as const

export const displayName = (p: Pick<PublicProfile, 'display_name' | 'username'> | null | undefined) =>
  p ? (p.display_name.trim() || p.username) : 'Пользователь'
