import { upsertHistory } from '@/lib/sync/remote'

export interface WatchEntry {
  id: string
  title: string
  titleRu: string
  cover: string
  watchedAt: number
}

export const HISTORY_KEY = 'aniori_watch_history'
const KEY = HISTORY_KEY
export const HISTORY_MAX = 20
const MAX = HISTORY_MAX

export function saveToHistory(entry: Omit<WatchEntry, 'watchedAt'>) {
  if (typeof window === 'undefined') return
  const prev: WatchEntry[] = getHistory()
  const filtered = prev.filter(e => e.id !== entry.id)
  const fresh = { ...entry, watchedAt: Date.now() }
  const updated = [fresh, ...filtered].slice(0, MAX)
  localStorage.setItem(KEY, JSON.stringify(updated))
  // Для вошедшего пользователя дублируем в Supabase (для гостя это no-op)
  void upsertHistory([fresh]).catch(() => {})
}

export function setHistory(list: WatchEntry[]) {
  if (typeof window === 'undefined') return
  localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)))
}

export function getHistory(): WatchEntry[] {
  if (typeof window === 'undefined') return []
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]')
  } catch {
    return []
  }
}

export function clearHistory() {
  if (typeof window === 'undefined') return
  localStorage.removeItem(KEY)
}
