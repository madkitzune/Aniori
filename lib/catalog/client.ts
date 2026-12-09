'use client'

// Клиентские хуки каталога: ходят в /api/catalog, кешируют ответы на время сессии.

import { useEffect, useState } from 'react'
import type { Anime } from '@/lib/anime'
import { buildCatalogParams, type CatalogPage, type CatalogQuery, type Genre } from './query'

const memo = new Map<string, Promise<unknown>>()

function getJson<T>(url: string, reuse = true): Promise<T> {
  if (reuse && memo.has(url)) return memo.get(url) as Promise<T>
  const p = fetch(url)
    .then(r => {
      if (!r.ok) throw new Error(String(r.status))
      return r.json() as Promise<T>
    })
    .catch(e => {
      memo.delete(url) // не кешируем ошибки
      throw e
    })
  if (reuse) memo.set(url, p)
  return p
}

export function catalogUrl(q: CatalogQuery) {
  return `/api/catalog?${buildCatalogParams(q)}`
}

/** Лента каталога. q = null — ещё не готовы параметры (ничего не грузим). */
export function useCatalogList(q: CatalogQuery | null) {
  const key = q ? catalogUrl(q) : null
  const [state, setState] = useState<{ key: string | null; data: CatalogPage<Anime> | null; error: boolean }>({
    key: null, data: null, error: false,
  })

  useEffect(() => {
    if (!key) return
    let alive = true
    getJson<CatalogPage<Anime>>(key)
      .then(data => alive && setState({ key, data, error: false }))
      .catch(() => alive && setState({ key, data: null, error: true }))
    return () => { alive = false }
  }, [key])

  const fresh = state.key === key
  return {
    items: fresh ? state.data?.items ?? [] : [],
    total: fresh ? state.data?.total ?? 0 : 0,
    loading: Boolean(key) && !fresh,
    error: fresh && state.error,
  }
}

export function useGenres(): Genre[] {
  const [genres, setGenres] = useState<Genre[]>([])
  useEffect(() => {
    let alive = true
    getJson<{ genres: Genre[] }>('/api/catalog?mode=genres')
      .then(d => alive && setGenres(d.genres ?? []))
      .catch(() => {})
    return () => { alive = false }
  }, [])
  return genres
}

export async function lookupAnime(ids: string[]): Promise<Anime[]> {
  if (!ids.length) return []
  const d = await getJson<{ items: Anime[] }>(`/api/catalog?mode=lookup&ids=${encodeURIComponent(ids.join(','))}`)
  // Сохраняем порядок исходного списка
  const byId = new Map(d.items.map(a => [a.id, a]))
  return ids.map(id => byId.get(id)).filter((a): a is Anime => !!a)
}

export async function randomAnime(): Promise<Anime | null> {
  const d = await getJson<{ item: Anime | null }>('/api/catalog?mode=random', false)
  return d.item
}

export async function suggestAnime(q: string): Promise<Anime[]> {
  const d = await getJson<{ items: Anime[] }>(`/api/catalog?mode=suggest&q=${encodeURIComponent(q)}`)
  return d.items ?? []
}

export async function countCatalog(q: CatalogQuery): Promise<number> {
  const d = await getJson<CatalogPage<Anime>>(catalogUrl({ ...q, limit: 1 }))
  return d.total
}

/** Лёгкая карточка из записи истории просмотра (там уже есть название и обложка) */
export function animeFromHistory(e: { id: string; title: string; titleRu: string; cover: string }): Anime {
  return {
    id: e.id, title: e.title, titleRu: e.titleRu, cover: e.cover,
    description: '', genre: [], year: 0, episodes: 0, status: 'finished', video: '',
  }
}
