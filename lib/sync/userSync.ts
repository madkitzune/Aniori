// Синхронизация localStorage ↔ Supabase для вошедшего пользователя.
//
// localStorage остаётся быстрым локальным кэшем: страница рисуется сразу,
// затем syncUserData() подтягивает данные из базы и перезаписывает кэш.
//
// Владелец кэша хранится в OWNER_KEY:
// - нет владельца (гость) → при входе гостевые данные переносятся в аккаунт;
// - владелец совпадает → база главная, локальная история дописывается;
// - владелец другой → чужой кэш стирается, данные берутся из базы.

import { BOOKMARKS_KEY, getBookmarks, setBookmarks } from '@/lib/bookmarks'
import { HISTORY_KEY, HISTORY_MAX, getHistory, setHistory, type WatchEntry } from '@/lib/watchHistory'
import {
  currentUserId,
  fetchBookmarks,
  fetchHistory,
  setRemoteBookmarks,
  upsertHistory,
} from './remote'

export const OWNER_KEY = 'aniori_cache_owner'
export const PROFILE_KEY = 'aniori-profile-config'

const USER_KEYS = [HISTORY_KEY, BOOKMARKS_KEY, PROFILE_KEY]

export type CacheOrigin = 'guest' | 'same' | 'none'

/** Стирает данные пользователя из localStorage (вызывать при выходе). */
export function clearUserCache() {
  if (typeof window === 'undefined') return
  for (const k of [...USER_KEYS, OWNER_KEY]) localStorage.removeItem(k)
}

let ownerPromise: Promise<{ userId: string | null; origin: CacheOrigin }> | null = null

/** Определяет пользователя и чей сейчас кэш. Выполняется один раз за загрузку страницы. */
export function resolveCacheOwner() {
  if (!ownerPromise) {
    ownerPromise = (async () => {
      const userId = await currentUserId().catch(() => null)
      if (!userId) return { userId: null, origin: 'none' as const }
      const owner = localStorage.getItem(OWNER_KEY)
      let origin: CacheOrigin
      if (!owner) origin = 'guest'
      else if (owner === userId) origin = 'same'
      else {
        for (const k of USER_KEYS) localStorage.removeItem(k)
        origin = 'same' // кэш пуст, переносить нечего
      }
      localStorage.setItem(OWNER_KEY, userId)
      return { userId, origin }
    })()
  }
  return ownerPromise
}

async function syncHistory(userId: string) {
  const remote = await fetchHistory(userId, HISTORY_MAX)
  if (!remote) return
  const local = getHistory()
  const byId = new Map<string, WatchEntry>()
  for (const e of [...remote, ...local]) {
    const prev = byId.get(e.id)
    if (!prev || e.watchedAt > prev.watchedAt) byId.set(e.id, e)
  }
  const merged = [...byId.values()].sort((a, b) => b.watchedAt - a.watchedAt).slice(0, HISTORY_MAX)
  // Отправляем то, чего в базе нет или что в базе старее
  const remoteAt = new Map(remote.map(e => [e.id, e.watchedAt]))
  const toUpload = merged.filter(e => (remoteAt.get(e.id) ?? -1) < e.watchedAt)
  if (toUpload.length) await upsertHistory(toUpload).catch(() => {})
  setHistory(merged)
}

async function syncBookmarks(userId: string, origin: CacheOrigin) {
  const remote = await fetchBookmarks(userId)
  if (!remote) return
  if (origin === 'guest') {
    // Первый вход на этом устройстве: добавляем гостевые закладки в аккаунт
    const missing = getBookmarks().filter(id => !remote.includes(id))
    if (missing.length) await setRemoteBookmarks(missing, true).catch(() => {})
    setBookmarks([...remote, ...missing])
  } else {
    // База главная: удаление на другом устройстве не должно «воскресать»
    setBookmarks(remote)
  }
}

let syncPromise: Promise<boolean> | null = null

/**
 * Подтягивает историю и закладки из Supabase в localStorage.
 * Возвращает true, если данные пользователя обновились (нужно перечитать кэш).
 */
export function syncUserData(): Promise<boolean> {
  if (!syncPromise) {
    syncPromise = (async () => {
      const { userId, origin } = await resolveCacheOwner()
      if (!userId) return false
      await Promise.all([
        syncHistory(userId).catch(() => {}),
        syncBookmarks(userId, origin).catch(() => {}),
      ])
      return true
    })()
  }
  return syncPromise
}
