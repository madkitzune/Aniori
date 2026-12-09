// Слой каталога с запасным вариантом: сначала AniLibria, при сбое — ручная подборка.
// Только для сервера (страницы и API-роуты).

import { Anime, animeList, getAnime, searchAnime, filterAdult } from '@/lib/anime'
import {
  fetchCatalog, fetchGenres, fetchRelease, fetchFranchiseSeasons, fetchRandom, searchReleases,
  type SeasonLink,
} from './anilibria'
import type { CatalogPage, CatalogQuery, Genre } from './query'
import { PAGE_SIZE } from './query'

function logFail(where: string, e: unknown) {
  console.warn(`[catalog] ${where}: AniLibria недоступна —`, e instanceof Error ? e.message : e)
}

/** Запасной каталог из lib/anime.ts с теми же фильтрами (насколько возможно) */
function offlinePage(q: CatalogQuery, genreNames: string[] = []): CatalogPage<Anime> {
  let list = q.search ? searchAnime(q.search, q.adult) : filterAdult(animeList, q.adult ?? false)
  if (q.status) list = list.filter(a => a.status === q.status)
  if (genreNames.length) list = list.filter(a => genreNames.every(g => a.genre.includes(g)))
  if (q.fromYear) list = list.filter(a => a.year >= q.fromYear!)
  if (q.toYear) list = list.filter(a => a.year <= q.toYear!)
  if (q.sort === 'year_desc') list = [...list].sort((a, b) => b.year - a.year)
  if (q.sort === 'year_asc') list = [...list].sort((a, b) => a.year - b.year)
  if (q.sort === 'rating') list = [...list].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
  const limit = q.limit ?? PAGE_SIZE
  const page = q.page ?? 1
  return {
    items: list.slice((page - 1) * limit, page * limit),
    total: list.length,
    page,
    totalPages: Math.max(1, Math.ceil(list.length / limit)),
    offline: true,
  }
}

export async function getGenres(): Promise<Genre[]> {
  try {
    return await fetchGenres()
  } catch (e) {
    logFail('genres', e)
    return []
  }
}

/** Старые ссылки вида ?genre=Экшн → id жанра AniLibria */
export function genreIdsByName(genres: Genre[], names: string[]): number[] {
  const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').trim()
  const wanted = new Set(names.map(norm))
  return genres.filter(g => wanted.has(norm(g.name))).map(g => g.id)
}

export async function getCatalogPage(
  q: CatalogQuery,
  genres: Genre[] = [],
  /** Имена жанров для запасной подборки, если id не удалось сопоставить */
  fallbackGenreNames: string[] = [],
): Promise<CatalogPage<Anime>> {
  try {
    if (q.rank === 'fav') return await rankedByFavorites(q)
    return await fetchCatalog(q)
  } catch (e) {
    logFail('catalog', e)
    const names = (q.genres ?? [])
      .map(id => genres.find(g => g.id === id)?.name)
      .filter((n): n is string => !!n)
    return offlinePage(q, names.length ? names : fallbackGenreNames)
  }
}

/** Популярное «по-честному»: самые добавляемые в избранное из первых 50 по фильтру */
async function rankedByFavorites(q: CatalogQuery): Promise<CatalogPage<Anime>> {
  const limit = q.limit ?? PAGE_SIZE
  const pool = await fetchCatalog({ ...q, rank: undefined, page: 1, limit: 50 })
  const maxYear = new Date().getFullYear()
  const items = pool.items
    .filter(a => !a.year || a.year <= maxYear)
    .sort((a, b) => (b.favorites ?? 0) - (a.favorites ?? 0))
    .slice(0, limit)
  return { items, total: items.length, page: 1, totalPages: 1 }
}

export async function getSuggestions(query: string): Promise<Anime[]> {
  try {
    return await searchReleases(query, 6)
  } catch (e) {
    logFail('search', e)
    return searchAnime(query).slice(0, 6)
  }
}

export async function getRandom(): Promise<Anime | null> {
  try {
    const [a] = await fetchRandom(1)
    return a ?? null
  } catch (e) {
    logFail('random', e)
    return animeList[Math.floor(Math.random() * animeList.length)] ?? null
  }
}

/** Тайтл для страницы просмотра: старый slug из подборки или alias/id AniLibria */
export async function getAnimeForWatch(id: string): Promise<{ anime: Anime; seasons?: SeasonLink[] } | null> {
  const legacy = getAnime(id)
  if (legacy) return { anime: legacy, seasons: legacy.seasons }

  let anime: Anime | null = null
  try {
    anime = await fetchRelease(id)
  } catch (e) {
    logFail('release', e)
    return null
  }
  if (!anime) return null
  const seasons = anime.anilibriaId ? await fetchFranchiseSeasons(anime.anilibriaId) : []
  return { anime, seasons: seasons.length ? seasons : undefined }
}

/** Несколько тайтлов по id (для закладок). Неизвестные id пропускаются. */
export async function lookupMany(ids: string[]): Promise<Anime[]> {
  const unique = Array.from(new Set(ids)).slice(0, 40)
  const results = await Promise.all(
    unique.map(async id => {
      const legacy = getAnime(id)
      if (legacy) return legacy
      try {
        return await fetchRelease(id)
      } catch {
        return null
      }
    }),
  )
  return results.filter((a): a is Anime => !!a)
}
