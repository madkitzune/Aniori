// Параметры каталога: общие для страницы (сервер), API-роута и клиентских лент.
// Ничего не импортирует из серверного кода — можно использовать в 'use client'.

export type SortKey = 'fresh' | 'rating' | 'year_desc' | 'year_asc'
export type StatusKey = 'ongoing' | 'finished'

export interface CatalogQuery {
  page?: number
  limit?: number
  search?: string
  /** id жанров AniLibria */
  genres?: number[]
  /** TV, ONA, WEB, OVA, OAD, MOVIE, DORAMA, SPECIAL */
  types?: string[]
  /** winter, spring, summer, autumn */
  seasons?: string[]
  fromYear?: number
  toYear?: number
  sort?: SortKey
  status?: StatusKey
  /** Показывать 18+ */
  adult?: boolean
  /**
   * 'fav' — для лент «Популярное»/«Топ»: берём до 50 тайтлов по фильтрам
   * и сортируем по числу добавлений в избранное (без анонсов будущих лет).
   */
  rank?: 'fav'
}

export const PAGE_SIZE = 24

export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'fresh', label: 'Недавно обновлённые' },
  { value: 'rating', label: 'Рейтинг AniLibria' },
  { value: 'year_desc', label: 'Сначала новые' },
  { value: 'year_asc', label: 'Сначала старые' },
]

export const TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: 'TV', label: 'ТВ-сериал' },
  { value: 'MOVIE', label: 'Фильм' },
  { value: 'ONA', label: 'ONA' },
  { value: 'OVA', label: 'OVA' },
  { value: 'SPECIAL', label: 'Спешл' },
  { value: 'WEB', label: 'WEB' },
  { value: 'OAD', label: 'OAD' },
  { value: 'DORAMA', label: 'Дорама' },
]

export const SEASON_OPTIONS: { value: string; label: string }[] = [
  { value: 'winter', label: 'Зима' },
  { value: 'spring', label: 'Весна' },
  { value: 'summer', label: 'Лето' },
  { value: 'autumn', label: 'Осень' },
]

export const STATUS_OPTIONS: { value: StatusKey; label: string }[] = [
  { value: 'ongoing', label: 'Онгоинг' },
  { value: 'finished', label: 'Завершён' },
]

const SORT_KEYS = new Set<SortKey>(['fresh', 'rating', 'year_desc', 'year_asc'])
const TYPE_KEYS = new Set(TYPE_OPTIONS.map(o => o.value))
const SEASON_KEYS = new Set(SEASON_OPTIONS.map(o => o.value))

const toInt = (v: string | null | undefined) => {
  if (!v) return undefined
  const n = parseInt(v, 10)
  return Number.isFinite(n) ? n : undefined
}

const list = (v: string | null | undefined) =>
  (v ?? '').split(',').map(s => s.trim()).filter(Boolean)

type ParamSource = URLSearchParams | Record<string, string | string[] | undefined>

function getter(src: ParamSource) {
  if (src instanceof URLSearchParams) return (k: string) => src.get(k)
  return (k: string) => {
    const v = src[k]
    return Array.isArray(v) ? v[0] ?? null : v ?? null
  }
}

/**
 * URL-параметры страницы /catalog → CatalogQuery.
 * q, genres=1,2, type=TV,MOVIE, season=winter, from=2015, to=2024, sort, status, page.
 * Старый параметр sort=title и genre=<имя> обрабатываются отдельно (имя → id на сервере).
 */
export function parseCatalogParams(src: ParamSource): CatalogQuery {
  const get = getter(src)
  const sort = get('sort') as SortKey | null
  const status = get('status')
  const page = toInt(get('page'))
  const limit = toInt(get('limit'))
  return {
    search: get('q')?.trim() || undefined,
    genres: list(get('genres')).map(Number).filter(n => Number.isInteger(n) && n > 0),
    types: list(get('type')).filter(t => TYPE_KEYS.has(t)),
    seasons: list(get('season')).filter(s => SEASON_KEYS.has(s)),
    fromYear: toInt(get('from')),
    toYear: toInt(get('to')),
    sort: sort && SORT_KEYS.has(sort) ? sort : undefined,
    status: status === 'ongoing' || status === 'finished' ? status : undefined,
    page: page && page > 0 ? page : 1,
    limit: limit && limit > 0 && limit <= 50 ? limit : undefined,
    adult: get('adult') === '1',
    rank: get('rank') === 'fav' ? 'fav' : undefined,
  }
}

/** CatalogQuery → строка URL-параметров (для ссылок и запросов к /api/catalog) */
export function buildCatalogParams(q: CatalogQuery): URLSearchParams {
  const p = new URLSearchParams()
  if (q.search) p.set('q', q.search)
  if (q.genres?.length) p.set('genres', q.genres.join(','))
  if (q.types?.length) p.set('type', q.types.join(','))
  if (q.seasons?.length) p.set('season', q.seasons.join(','))
  if (q.fromYear) p.set('from', String(q.fromYear))
  if (q.toYear) p.set('to', String(q.toYear))
  if (q.sort) p.set('sort', q.sort)
  if (q.status) p.set('status', q.status)
  if (q.page && q.page > 1) p.set('page', String(q.page))
  if (q.limit) p.set('limit', String(q.limit))
  if (q.adult) p.set('adult', '1')
  if (q.rank) p.set('rank', q.rank)
  return p
}

export function hasActiveFilters(q: CatalogQuery): boolean {
  return Boolean(
    q.search || q.genres?.length || q.types?.length || q.seasons?.length ||
    q.fromYear || q.toYear || q.sort || q.status || (q.page && q.page > 1)
  )
}

// Названия жанров из старой ручной подборки → как они называются в AniLibria
const GENRE_ALIASES: Record<string, string> = {
  'экшн': 'экшен',
  'sci-fi': 'фантастика',
  'тёмное фэнтези': 'фэнтези',
  'темное фэнтези': 'фэнтези',
  'историческое': 'исторический',
  'сэйнэн': 'сейнен',
  'сверхспособности': 'супер сила',
}

const normGenre = (s: string) => {
  const n = s.toLowerCase().trim()
  return (GENRE_ALIASES[n] ?? n).replace(/ё/g, 'е')
}

/** Имена жанров (в т.ч. старые, «Экшн») → id жанров AniLibria */
export function genreIdsByName(genres: Genre[], names: string[] = []): number[] {
  const wanted = new Set(names.map(normGenre))
  return genres.filter(g => wanted.has(normGenre(g.name))).map(g => g.id)
}

export interface Genre {
  id: number
  name: string
}

export interface CatalogPage<T> {
  items: T[]
  total: number
  page: number
  totalPages: number
  /** true — AniLibria недоступна, показана запасная подборка */
  offline?: boolean
}
