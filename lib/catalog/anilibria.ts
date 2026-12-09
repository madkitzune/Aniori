// Клиент публичного API AniLibria (v1) для каталога.
// Используется только на сервере: страницы и /api/catalog.
// Документация: https://anilibria.top/api/docs/v1
//
// Если API недоступно, функции бросают ошибку — вызывающий код
// показывает запасную подборку из lib/anime.ts.

import type { Anime } from '@/lib/anime'
import type { CatalogPage, CatalogQuery, Genre, SortKey } from './query'
import { PAGE_SIZE } from './query'

export const ANILIBRIA_ORIGIN = (process.env.ANILIBRIA_ORIGIN ?? 'https://anilibria.top').replace(/\/$/, '')
const API = `${ANILIBRIA_ORIGIN}/api/v1`

/** Сколько секунд Next.js кеширует ответы API */
const REVALIDATE = {
  catalog: 600,
  release: 900,
  genres: 86_400,
  search: 300,
} as const

// ── Типы ответов API (только нужные поля, всё опционально — API меняется) ─────

interface ApiValue { value?: string; description?: string | null; label?: string | null }
interface ApiImage { src?: string | null; preview?: string | null; thumbnail?: string | null }

export interface ApiRelease {
  id: number
  alias?: string
  year?: number
  type?: ApiValue | null
  season?: ApiValue | null
  name?: { main?: string | null; english?: string | null; alternative?: string | null }
  poster?: (ApiImage & { optimized?: ApiImage | null }) | null
  description?: string | null
  is_ongoing?: boolean
  is_in_production?: boolean
  age_rating?: (ApiValue & { is_adult?: boolean }) | null
  episodes_total?: number | null
  episodes?: unknown[]
  genres?: { id: number; name: string }[]
  added_in_users_favorites?: number
  is_blocked_by_geo?: boolean
  is_blocked_by_copyrights?: boolean
}

interface ApiCatalogResponse {
  data?: ApiRelease[]
  meta?: { pagination?: { total?: number; current_page?: number; total_pages?: number } }
}

// ── Запросы ───────────────────────────────────────────────────────────────────

async function api<T>(path: string, revalidate: number): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    headers: { Accept: 'application/json' },
    next: { revalidate },
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error(`AniLibria ${res.status} ${path}`)
  return (await res.json()) as T
}

const SORTING: Record<SortKey, string> = {
  fresh: 'FRESH_AT_DESC',
  rating: 'RATING_DESC',
  year_desc: 'YEAR_DESC',
  year_asc: 'YEAR_ASC',
}

const SAFE_AGE = ['R0_PLUS', 'R6_PLUS', 'R12_PLUS', 'R16_PLUS']

export async function fetchCatalog(q: CatalogQuery): Promise<CatalogPage<Anime>> {
  const p = new URLSearchParams()
  p.set('page', String(q.page ?? 1))
  p.set('limit', String(q.limit ?? PAGE_SIZE))
  // Формат фильтров — как в официальном приложении AniLibria: f[ключ]=a,b,c
  if (q.genres?.length) p.set('f[genres]', q.genres.join(','))
  if (q.types?.length) p.set('f[types]', q.types.join(','))
  if (q.seasons?.length) p.set('f[seasons]', q.seasons.join(','))
  if (q.fromYear) p.set('f[years][from_year]', String(q.fromYear))
  if (q.toYear) p.set('f[years][to_year]', String(q.toYear))
  if (q.search) p.set('f[search]', q.search)
  p.set('f[sorting]', SORTING[q.sort ?? 'fresh'])
  if (q.status) p.set('f[publish_statuses]', q.status === 'ongoing' ? 'IS_ONGOING' : 'IS_NOT_ONGOING')
  if (!q.adult) p.set('f[age_ratings]', SAFE_AGE.join(','))

  const data = await api<ApiCatalogResponse>(`/anime/catalog/releases?${p}`, REVALIDATE.catalog)
  const items = (data.data ?? []).map(toAnime)
  const pg = data.meta?.pagination
  return {
    items,
    total: pg?.total ?? items.length,
    page: pg?.current_page ?? q.page ?? 1,
    totalPages: Math.max(1, pg?.total_pages ?? 1),
  }
}

export async function fetchGenres(): Promise<Genre[]> {
  const data = await api<{ id: number; name: string }[]>(
    '/anime/catalog/references/genres', REVALIDATE.genres,
  )
  return (Array.isArray(data) ? data : [])
    .filter(g => g && typeof g.id === 'number' && g.name)
    .map(g => ({ id: g.id, name: g.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
}

/** Релиз по alias или числовому id. null — не найден. */
export async function fetchRelease(idOrAlias: string | number): Promise<Anime | null> {
  try {
    const r = await api<ApiRelease>(
      `/anime/releases/${encodeURIComponent(String(idOrAlias))}`, REVALIDATE.release,
    )
    return r && typeof r.id === 'number' ? toAnime(r) : null
  } catch (e) {
    if (e instanceof Error && /AniLibria 404/.test(e.message)) return null
    throw e
  }
}

/** Быстрый поиск для подсказок (без пагинации) */
export async function searchReleases(query: string, limit = 8): Promise<Anime[]> {
  const data = await api<ApiRelease[]>(
    `/app/search/releases?query=${encodeURIComponent(query)}`, REVALIDATE.search,
  )
  return (Array.isArray(data) ? data : []).slice(0, limit).map(toAnime)
}

export async function fetchRandom(limit = 1): Promise<Anime[]> {
  const res = await fetch(`${API}/anime/releases/random?limit=${limit}`, {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error(`AniLibria ${res.status} random`)
  const data = (await res.json()) as ApiRelease[] | { data?: ApiRelease[] }
  const list = Array.isArray(data) ? data : data.data ?? []
  return list.map(toAnime)
}

export interface SeasonLink {
  label: string
  anilibriaId: number
  alias?: string
}

/**
 * Связанные релизы франшизы (сезоны, фильмы) — для переключателя сезонов в плеере.
 * Пустой массив, если франшизы нет или API ответило не так, как ожидалось.
 */
export async function fetchFranchiseSeasons(releaseId: number): Promise<SeasonLink[]> {
  try {
    type FR = {
      release_id?: number
      sort_order?: number
      release?: ApiRelease
    }
    type Franchise = { franchise_releases?: FR[] }
    const data = await api<Franchise[] | Franchise>(
      `/anime/franchises/release/${releaseId}`, REVALIDATE.release,
    )
    const franchise = Array.isArray(data) ? data[0] : data
    const members = Array.isArray(franchise?.franchise_releases) ? franchise.franchise_releases : []
    // Сериалы нумеруем «Сезон 1, 2…», остальное — «Фильм · 2020», «OVA · 2019»
    const SERIES = new Set(['TV', 'ONA', 'WEB'])
    let seasonNo = 0
    const seasons = members
      .map(fr => ({ fr, id: fr.release?.id ?? fr.release_id }))
      .filter((x): x is { fr: FR; id: number } => typeof x.id === 'number')
      .sort((a, b) => (a.fr.sort_order ?? 0) - (b.fr.sort_order ?? 0))
      .map(({ fr, id }) => {
        const r = fr.release
        const typeValue = r?.type?.value ?? ''
        let label: string
        if (SERIES.has(typeValue)) {
          seasonNo += 1
          label = `Сезон ${seasonNo}`
        } else {
          label = [r?.type?.description, r?.year].filter(Boolean).join(' · ') || r?.name?.main || `Релиз ${id}`
        }
        return { label, anilibriaId: id, alias: r?.alias }
      })
    return seasons.length > 1 ? seasons : []
  } catch {
    return []
  }
}

// ── Преобразование в формат сайта ─────────────────────────────────────────────

export const PLACEHOLDER_COVER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="440"><rect width="320" height="440" fill="#1a1a1a"/><path d="M135 190l60 30-60 30z" fill="#333"/></svg>')

export function posterUrl(poster: ApiRelease['poster']): string {
  const path =
    poster?.optimized?.src ?? poster?.src ?? poster?.optimized?.preview ?? poster?.preview ?? ''
  if (!path) return PLACEHOLDER_COVER
  if (/^https?:\/\//.test(path)) return path
  return `${ANILIBRIA_ORIGIN}${path.startsWith('/') ? '' : '/'}${path}`
}

function cleanText(s: string | null | undefined): string {
  return (s ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\r/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function toAnime(r: ApiRelease): Anime {
  const ru = r.name?.main?.trim() || r.name?.english?.trim() || `Релиз ${r.id}`
  const en = r.name?.english?.trim() || ru
  return {
    id: r.alias || String(r.id),
    title: en,
    titleRu: ru,
    description: cleanText(r.description),
    genre: (r.genres ?? []).map(g => g.name).filter(Boolean),
    year: r.year ?? 0,
    episodes: r.episodes_total ?? (Array.isArray(r.episodes) ? r.episodes.length : 0),
    status: r.is_ongoing ? 'ongoing' : 'finished',
    cover: posterUrl(r.poster),
    video: '',
    aliases: r.name?.alternative ? [r.name.alternative] : undefined,
    anilibriaId: r.id,
    favorites: r.added_in_users_favorites,
    kind: r.type?.description ?? r.type?.value ?? undefined,
    ageRating: r.age_rating?.label ?? undefined,
    season: r.season?.description ?? undefined,
    isAdult: Boolean(r.age_rating?.is_adult),
  }
}
