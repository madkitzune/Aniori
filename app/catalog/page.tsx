import { Suspense } from 'react'
import Link from 'next/link'
import AnimeCard from '@/components/AnimeCard'
import AnimatedBg from '@/components/AnimatedBg'
import CatalogFilters from '@/components/CatalogFilters'
import CatalogSearch from '@/components/CatalogSearch'
import CatalogBoard from '@/components/catalog/CatalogBoard'
import Pagination from '@/components/catalog/Pagination'
import { parseCatalogParams, buildCatalogParams, hasActiveFilters } from '@/lib/catalog/query'
import { getCatalogPage, getGenres, genreIdsByName } from '@/lib/catalog/service'

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function plural(n: number) {
  const mod10 = n % 10, mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return 'тайтл'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'тайтла'
  return 'тайтлов'
}

export default async function CatalogPage({ searchParams }: Props) {
  const raw = await searchParams
  const query = parseCatalogParams(raw)
  const genres = await getGenres()

  // Старые ссылки ?genre=Экшн (из лент и страницы тайтла) → id жанра
  const legacyGenre = typeof raw.genre === 'string' ? raw.genre : undefined
  if (legacyGenre) {
    const ids = genreIdsByName(genres, [legacyGenre])
    query.genres = Array.from(new Set([...(query.genres ?? []), ...ids]))
  }

  // ── Главная каталога: настраиваемые ленты ───────────────────────────────────
  if (!hasActiveFilters(query) && !legacyGenre) {
    return (
      <div className="relative px-5 md:px-10 py-6">
        <AnimatedBg overlay="rgba(10,10,10,0.45)" />
        <div className="relative z-[2]">
          <CatalogSearch />
          <div className="flex flex-wrap gap-2 mb-6">
            <Link href="/catalog?sort=fresh" className="catalog-quick-link">
              <i className="ti ti-layout-grid" aria-hidden="true" /> Весь каталог и фильтры
            </Link>
            <Link href="/catalog?status=ongoing&sort=fresh" className="catalog-quick-link">
              <i className="ti ti-broadcast" aria-hidden="true" /> Онгоинги
            </Link>
            <Link href="/catalog?type=MOVIE&sort=rating" className="catalog-quick-link">
              <i className="ti ti-movie" aria-hidden="true" /> Фильмы
            </Link>
            <Link href={`/catalog?from=${new Date().getFullYear()}&sort=rating`} className="catalog-quick-link">
              <i className="ti ti-calendar" aria-hidden="true" /> Этого года
            </Link>
          </div>
          <CatalogBoard />
        </div>
      </div>
    )
  }

  // ── Поиск / фильтры / пагинация ─────────────────────────────────────────────
  const result = await getCatalogPage(query, genres, legacyGenre ? [legacyGenre] : [])
  const baseParams = buildCatalogParams({ ...query, page: 1 })
  const genreNames = (query.genres ?? [])
    .map(id => genres.find(g => g.id === id)?.name)
    .filter(Boolean)
    .join(', ') || legacyGenre || ''

  return (
    <div className="relative px-5 md:px-10 py-8">
      <AnimatedBg />
      <div className="fixed inset-0 z-[1] bg-black/60 pointer-events-none" />
      <div className="relative z-[2]">
        <CatalogSearch defaultValue={query.search} />
        <Suspense>
          <CatalogFilters genres={genres} />
        </Suspense>

        {result.offline && (
          <div style={{ background: '#2a1f12', border: '1px solid #5a4322', borderRadius: 10, padding: '10px 14px', marginBottom: 16, color: '#e0b873', fontSize: 13, display: 'flex', gap: 8, alignItems: 'center' }}>
            <i className="ti ti-cloud-off" style={{ fontSize: 16 }} aria-hidden="true" />
            Каталог AniLibria сейчас не отвечает — показана наша подборка. Попробуйте обновить страницу чуть позже.
          </div>
        )}

        <h2 className="text-lg font-semibold mb-4 text-white">
          {query.search ? <>Результаты по «{query.search}»</> : 'Каталог'}
          {genreNames && <span className="text-[#aaa] font-normal"> · {genreNames}</span>}
          <span className="text-[#666] font-normal text-sm ml-2">
            {result.total} {plural(result.total)}
            {result.totalPages > 1 && ` · стр. ${result.page} из ${result.totalPages}`}
          </span>
        </h2>

        {result.items.length === 0 ? (
          <p className="text-[#aaa]">Ничего не найдено. Попробуйте другое название или уберите часть фильтров.</p>
        ) : (
          <div className="flex flex-wrap gap-4">
            {result.items.map(a => <AnimeCard key={a.id} anime={a} />)}
          </div>
        )}

        <Pagination page={result.page} totalPages={result.totalPages} baseParams={baseParams} />
      </div>
    </div>
  )
}
