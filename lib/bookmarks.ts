import { setRemoteBookmarks } from '@/lib/sync/remote'

export const BOOKMARKS_KEY = 'aniori_bookmarks'
const KEY = BOOKMARKS_KEY

export function getBookmarks(): string[] {
  if (typeof window === 'undefined') return []
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]')
  } catch {
    return []
  }
}

export function isBookmarked(id: string): boolean {
  return getBookmarks().includes(id)
}

export function toggleBookmark(id: string): boolean {
  const list = getBookmarks()
  const has = list.includes(id)
  const next = has ? list.filter(x => x !== id) : [...list, id]
  localStorage.setItem(KEY, JSON.stringify(next))
  // Для вошедшего пользователя дублируем в Supabase (для гостя это no-op)
  void setRemoteBookmarks([id], !has).catch(() => {})
  return !has
}

export function setBookmarks(ids: string[]) {
  if (typeof window === 'undefined') return
  localStorage.setItem(KEY, JSON.stringify(ids))
}
