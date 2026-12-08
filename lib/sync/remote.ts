// Тонкий слой над таблицами Supabase (supabase/migrations/*_user_data.sql).
// Все функции молча ничего не делают для гостя или без ключей Supabase:
// тогда данные живут только в localStorage.

import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { isSupabaseConfigured } from '@/lib/supabase/guest'

let client: SupabaseClient | null = null
function db(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null
  if (!client) client = createClient()
  return client
}

export async function currentUserId(): Promise<string | null> {
  const supabase = db()
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session?.user.id ?? null
}

export interface RemoteHistoryEntry {
  id: string
  title: string
  titleRu: string
  cover: string
  watchedAt: number
}

interface HistoryRow {
  anime_id: string
  title: string
  title_ru: string
  cover: string
  watched_at: string
}

const toRow = (userId: string, e: RemoteHistoryEntry) => ({
  user_id: userId,
  anime_id: e.id,
  title: e.title.slice(0, 300),
  title_ru: e.titleRu.slice(0, 300),
  cover: e.cover.slice(0, 1000),
  watched_at: new Date(e.watchedAt).toISOString(),
})

export async function fetchHistory(userId: string, limit: number): Promise<RemoteHistoryEntry[] | null> {
  const supabase = db()
  if (!supabase) return null
  const { data, error } = await supabase
    .from('watch_history')
    .select('anime_id, title, title_ru, cover, watched_at')
    .eq('user_id', userId)
    .order('watched_at', { ascending: false })
    .limit(limit)
  if (error || !data) return null
  return (data as HistoryRow[]).map(r => ({
    id: r.anime_id,
    title: r.title,
    titleRu: r.title_ru,
    cover: r.cover,
    watchedAt: new Date(r.watched_at).getTime(),
  }))
}

export async function upsertHistory(entries: RemoteHistoryEntry[]): Promise<void> {
  const supabase = db()
  if (!supabase || !entries.length) return
  const userId = await currentUserId()
  if (!userId) return
  await supabase.from('watch_history').upsert(entries.map(e => toRow(userId, e)))
}

export async function fetchBookmarks(userId: string): Promise<string[] | null> {
  const supabase = db()
  if (!supabase) return null
  const { data, error } = await supabase
    .from('bookmarks')
    .select('anime_id')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
  if (error || !data) return null
  return (data as { anime_id: string }[]).map(r => r.anime_id)
}

export async function setRemoteBookmarks(ids: string[], on: boolean): Promise<void> {
  const supabase = db()
  if (!supabase || !ids.length) return
  const userId = await currentUserId()
  if (!userId) return
  if (on) {
    await supabase
      .from('bookmarks')
      .upsert(ids.map(anime_id => ({ user_id: userId, anime_id })), { ignoreDuplicates: true })
  } else {
    await supabase.from('bookmarks').delete().eq('user_id', userId).in('anime_id', ids)
  }
}

export async function fetchProfileConfig(userId: string): Promise<Record<string, unknown> | null> {
  const supabase = db()
  if (!supabase) return null
  const { data, error } = await supabase
    .from('profiles')
    .select('config')
    .eq('id', userId)
    .maybeSingle()
  if (error || !data) return null
  return (data.config ?? {}) as Record<string, unknown>
}

export async function saveProfileConfig(config: object): Promise<void> {
  const supabase = db()
  if (!supabase) return
  const userId = await currentUserId()
  if (!userId) return
  await supabase.from('profiles').update({ config }).eq('id', userId)
}
