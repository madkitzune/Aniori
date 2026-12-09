'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { getAnime, Anime, scoreLabel } from '@/lib/anime'
import {
  CatalogBlock, CatalogBlockType, StatusFilter, loadCatalogConfig, saveCatalogConfig, resetCatalogConfig,
  blockTitle, DEFAULT_CATALOG, SINGLE_TYPES,
} from '@/lib/catalog-config'
import type { CatalogQuery, Genre } from '@/lib/catalog/query'
import {
  useCatalogList, useGenres, lookupAnime, randomAnime, countCatalog, animeFromHistory,
} from '@/lib/catalog/client'
import { getHistory } from '@/lib/watchHistory'
import { getBookmarks, isBookmarked, toggleBookmark } from '@/lib/bookmarks'
import { useUserDataSync } from '@/lib/sync/useUserDataSync'
import { getHidden, addHidden, clearHidden } from '@/lib/hidden'
import AnimeRow from '@/components/AnimeRow'
import AnimeCard from '@/components/AnimeCard'

const DISCOVERY: CatalogBlockType[] = ['popular', 'new', 'top', 'ongoing', 'genre', 'custom']

const ROW_LIMIT = 18

const genreIds = (all: Genre[], names: string[] = []) =>
  names.map(n => all.find(g => g.name === n)?.id).filter((id): id is number => typeof id === 'number')

/** Запрос к каталогу для ленты. null — ленте не нужен каталог или ещё не загружены жанры. */
function queryFor(b: CatalogBlock, genres: Genre[]): CatalogQuery | null {
  const year = new Date().getFullYear()
  switch (b.type) {
    case 'popular': return { sort: 'rating', fromYear: year - 1, toYear: year, rank: 'fav', limit: ROW_LIMIT }
    case 'new':     return { sort: 'fresh', limit: ROW_LIMIT }
    case 'top':     return { sort: 'rating', rank: 'fav', limit: ROW_LIMIT }
    case 'ongoing': return { status: 'ongoing', sort: 'fresh', limit: ROW_LIMIT }
    case 'genre': {
      if (!genres.length || !b.genre) return null
      const ids = genreIds(genres, [b.genre])
      return ids.length ? { genres: ids, sort: 'rating', rank: 'fav', limit: ROW_LIMIT } : null
    }
    case 'custom': {
      if (b.genres?.length && !genres.length) return null
      return { genres: genreIds(genres, b.genres), status: b.status, sort: 'rating', rank: 'fav', limit: ROW_LIMIT }
    }
    default: return null
  }
}

/** Ссылка «Все →» на полный каталог с теми же фильтрами */
function moreHrefFor(b: CatalogBlock): string | undefined {
  const year = new Date().getFullYear()
  switch (b.type) {
    case 'popular': return `/catalog?sort=rating&from=${year - 1}&to=${year}`
    case 'new':     return '/catalog?sort=fresh'
    case 'top':     return '/catalog?sort=rating'
    case 'ongoing': return '/catalog?status=ongoing&sort=fresh'
    case 'genre':   return b.genre ? `/catalog?genre=${encodeURIComponent(b.genre)}&sort=rating` : undefined
    default:        return undefined
  }
}

export default function CatalogBoard() {
  const [config, setConfig] = useState<CatalogBlock[]>(DEFAULT_CATALOG)
  const [loaded, setLoaded] = useState(false)
  const [editMode, setEditMode] = useState(false)
  const [showPicker, setShowPicker] = useState(false)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [history, setHistory] = useState<Anime[]>([])
  const [bookmarks, setBookmarks] = useState<Anime[]>([])
  const [watchedIds, setWatchedIds] = useState<Set<string>>(new Set())
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [randomPick, setRandomPick] = useState<Anime | null>(null)

  const synced = useUserDataSync()
  const genres = useGenres()
  const allGenreNames = useMemo(() => genres.map(g => g.name), [genres])

  // История и закладки: из localStorage сразу, затем повторно после синхронизации с Supabase
  useEffect(() => {
    const hist = getHistory()
    setHistory(hist.map(h => getAnime(h.id) ?? animeFromHistory(h)))
    setWatchedIds(new Set(hist.map(h => h.id)))
    let alive = true
    lookupAnime(getBookmarks())
      .then(list => { if (alive) setBookmarks(list) })
      .catch(() => { if (alive) setBookmarks(getBookmarks().map(id => getAnime(id)).filter((a): a is Anime => !!a)) })
    return () => { alive = false }
  }, [synced])

  const reroll = () => { randomAnime().then(setRandomPick).catch(() => {}) }

  useEffect(() => {
    setConfig(loadCatalogConfig())
    setHidden(new Set(getHidden()))
    reroll()
    setLoaded(true)
  }, [])

  // Баннер — самый свежий популярный тайтл
  const heroFeed = useCatalogList(config.some(b => b.type === 'hero') ? queryFor({ key: 'popular', type: 'popular' }, genres) : null)
  const featured = heroFeed.items.find(a => !hidden.has(a.id) && a.description) ?? heroFeed.items[0] ?? null

  const hideAnime = (id: string) => setHidden(new Set(addHidden(id)))
  const showAllHidden = () => { clearHidden(); setHidden(new Set()) }

  const persist = (next: CatalogBlock[]) => {
    setConfig(next)
    saveCatalogConfig(next)
  }

  const remove = (key: string) => persist(config.filter(b => b.key !== key))

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir
    if (j < 0 || j >= config.length) return
    const next = [...config]
    ;[next[i], next[j]] = [next[j], next[i]]
    persist(next)
  }

  // Перетаскивание: живой перенос элемента на позицию i
  const onDragEnter = (i: number) => {
    if (dragIndex === null || dragIndex === i) return
    const next = [...config]
    const [item] = next.splice(dragIndex, 1)
    next.splice(i, 0, item)
    persist(next)
    setDragIndex(i)
  }

  const addBlock = (type: CatalogBlockType, genre?: string) => {
    const key = type === 'genre' ? `g-${genre}` : type
    if (config.some(b => b.key === key)) return
    persist([...config, { key, type, genre }])
    setShowPicker(false)
  }

  const reset = () => {
    resetCatalogConfig()
    setConfig(DEFAULT_CATALOG)
    setShowPicker(false)
  }

  const addCustom = (block: CatalogBlock) => {
    persist([...config, block])
    setShowPicker(false)
  }


  // Доступные для добавления варианты
  const presentKeys = new Set(config.map(b => b.key))
  const availableSingles = SINGLE_TYPES.filter(t => !presentKeys.has(t))
  const availableGenres = allGenreNames.filter(g => !presentKeys.has(`g-${g}`))

  if (!loaded) {
    return <div style={{ minHeight: 300 }} />
  }

  return (
    <div className={`transition-all duration-300 ${editMode ? 'md:pr-[356px]' : ''}`}>
      {/* Кнопка настройки */}
      <div className="flex justify-end mb-3">
        <button
          onClick={() => { setEditMode(v => !v); setShowPicker(false) }}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm transition-all"
          style={{
            background: editMode ? '#fff' : '#1a1a1a',
            color: editMode ? '#111' : '#aaa',
            border: '1px solid #2a2a2a',
          }}
        >
          <i className={`ti ${editMode ? 'ti-check' : 'ti-adjustments-horizontal'}`} style={{ fontSize: 16 }} aria-hidden="true" />
          {editMode ? 'Готово' : 'Настроить ленты'}
        </button>
      </div>

      {/* Панель настройки — боковая панель, как в профиле */}
      {editMode && (
        <>
          <div className="fixed inset-0 z-[1999] md:hidden" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={() => { setEditMode(false); setShowPicker(false) }} />
          <div className="fixed right-0 z-[2000] flex flex-col" style={{ top: 72, height: 'calc(100vh - 72px)', width: 'min(340px, 92vw)', background: '#141414', borderLeft: '1px solid #222' }}>
            <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: '1px solid #222' }}>
              <h2 className="text-white font-semibold" style={{ fontSize: 16 }}>Настройка лент</h2>
              <button onClick={() => { setEditMode(false); setShowPicker(false) }} className="text-[#666] hover:text-white transition-colors" aria-label="Закрыть">
                <i className="ti ti-x" style={{ fontSize: 18 }} aria-hidden="true" />
              </button>
            </div>
            <div className="px-5 py-4 no-scrollbar" style={{ overflowY: 'auto', flex: 1, minHeight: 0 }}>
          <div className="flex items-center justify-between mb-2">
            <p style={{ color: '#888', fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Ленты</p>
            <button onClick={reset} style={{ color: '#666', fontSize: 12, background: 'none', border: 'none', cursor: 'pointer' }}>Сбросить</button>
          </div>

          {hidden.size > 0 && (
            <div className="flex items-center justify-between mb-3 px-2 py-2 rounded-lg" style={{ background: '#1a1410', border: '1px solid #2a2218' }}>
              <span style={{ color: '#9a8a6a', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                <i className="ti ti-eye-off" style={{ fontSize: 14 }} aria-hidden="true" /> Скрыто: {hidden.size}
              </span>
              <button onClick={showAllHidden} style={{ color: '#c0a87a', fontSize: 12, background: 'none', border: 'none', cursor: 'pointer' }}>
                Показать все
              </button>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            {config.map((b, i) => (
              <div
                key={b.key}
                onDragOver={e => e.preventDefault()}
                onDragEnter={() => onDragEnter(i)}
                className={`flex items-center gap-2 px-2 py-2 rounded-lg ${dragIndex === i ? 'drag-shimmer' : ''}`}
                style={{ background: '#1a1a1a', position: 'relative', opacity: dragIndex === i ? 0.92 : 1 }}
              >
                <i
                  className="ti ti-grip-vertical"
                  draggable
                  onDragStart={() => setDragIndex(i)}
                  onDragEnd={() => { setDragIndex(null); saveCatalogConfig(config) }}
                  style={{ fontSize: 16, color: '#666', flexShrink: 0, cursor: 'grab' }}
                  aria-hidden="true"
                />
                <span style={{ flex: 1, color: '#fff', fontSize: 13 }}>{blockTitle(b)}</span>
                <button onClick={() => move(i, -1)} disabled={i === 0} aria-label="Вверх"
                  style={{ color: '#777', background: 'none', border: 'none', cursor: i === 0 ? 'default' : 'pointer', opacity: i === 0 ? 0.3 : 1, fontSize: 16 }}>
                  <i className="ti ti-chevron-up" aria-hidden="true" />
                </button>
                <button onClick={() => move(i, 1)} disabled={i === config.length - 1} aria-label="Вниз"
                  style={{ color: '#777', background: 'none', border: 'none', cursor: i === config.length - 1 ? 'default' : 'pointer', opacity: i === config.length - 1 ? 0.3 : 1, fontSize: 16 }}>
                  <i className="ti ti-chevron-down" aria-hidden="true" />
                </button>
                <button onClick={() => remove(b.key)} aria-label="Удалить"
                  style={{ color: '#a35', background: 'none', border: 'none', cursor: 'pointer', fontSize: 15 }}>
                  <i className="ti ti-trash" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          {/* Добавление лент */}
          {(availableSingles.length > 0 || availableGenres.length > 0) && (
            <div className="mt-3">
              <button
                onClick={() => setShowPicker(v => !v)}
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm w-full justify-center transition-all"
                style={{ background: '#1f1f1f', color: '#aaa', border: '1px dashed #333' }}
              >
                <i className={`ti ${showPicker ? 'ti-x' : 'ti-plus'}`} style={{ fontSize: 15 }} aria-hidden="true" />
                {showPicker ? 'Закрыть' : 'Добавить ленту'}
              </button>

              {showPicker && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {availableSingles.map(t => (
                    <button key={t} onClick={() => addBlock(t)}
                      className="px-3 py-1.5 rounded-lg text-xs transition-all hover:brightness-125"
                      style={{ background: '#242424', color: '#ccc', border: '1px solid #2e2e2e' }}>
                      + {blockTitle({ key: t, type: t })}
                    </button>
                  ))}
                  {availableGenres.map(g => (
                    <button key={g} onClick={() => addBlock('genre', g)}
                      className="px-3 py-1.5 rounded-lg text-xs transition-all hover:brightness-125"
                      style={{ background: '#242424', color: '#9aa', border: '1px solid #2e2e2e' }}>
                      + {g}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Конструктор своей ленты */}
          <CustomBuilder onCreate={addCustom} genres={genres} />
            </div>
          </div>
        </>
      )}

      {/* Ленты */}
      {config.map(b => {
        if (b.type === 'hero') {
          return featured ? <HeroBlock key={b.key} anime={featured} /> : null
        }
        if (b.type === 'random') {
          if (!randomPick) return null
          return <RandomSpotlight key={b.key} anime={randomPick} onReroll={reroll} />
        }
        if (b.type === 'continue' || b.type === 'my-list') {
          const items = b.type === 'continue' ? history : bookmarks
          if (items.length === 0) return null
          return <AnimeRow key={b.key} title={blockTitle(b)} items={items} />
        }
        return (
          <FeedRow
            key={b.key}
            block={b}
            query={queryFor(b, genres)}
            hidden={hidden}
            watchedIds={watchedIds}
            onHide={DISCOVERY.includes(b.type) ? hideAnime : undefined}
          />
        )
      })}
    </div>
  )
}

function FeedRow({ block, query, hidden, watchedIds, onHide }: {
  block: CatalogBlock
  query: CatalogQuery | null
  hidden: Set<string>
  watchedIds: Set<string>
  onHide?: (id: string) => void
}) {
  const { items: raw, loading } = useCatalogList(query)
  const items = raw.filter(a => !hidden.has(a.id))
  const title = blockTitle(block)

  if (loading || (!query && block.type !== 'custom')) return <RowSkeleton title={title} />
  // Своя лента показывается даже пустой — с пометкой-предупреждением
  if (block.type === 'custom') {
    return <CustomRail title={title} items={items} watchedIds={watchedIds} onHide={onHide} />
  }
  if (items.length === 0) return null
  return (
    <AnimeRow
      title={title}
      items={items}
      moreHref={moreHrefFor(block)}
      watchedIds={watchedIds}
      onHide={onHide}
    />
  )
}

function RowSkeleton({ title }: { title: string }) {
  return (
    <section className="mb-8" aria-busy="true">
      <h2 className="section-title" style={{ marginBottom: 12 }}>{title}</h2>
      <div className="flex gap-4 overflow-hidden">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="flex-shrink-0 rounded-xl" style={{ width: 160, height: 220, background: '#1c1c1c', animation: 'skeletonPulse 1.6s ease-in-out infinite' }} />
        ))}
      </div>
    </section>
  )
}

function CustomRail({ title, items, watchedIds, onHide }: { title: string; items: Anime[]; watchedIds: Set<string>; onHide?: (id: string) => void }) {
  const empty = items.length === 0
  return (
    <section className="mb-8">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <h2 className="section-title" style={{ margin: 0, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 6 }}>
          {title}
          {empty && (
            <i className="ti ti-alert-triangle" style={{ fontSize: 14, color: '#f5b942' }} title="Пока нет тайтлов" aria-hidden="true" />
          )}
        </h2>
        <div style={{ flex: 1, height: 1, background: '#1e1e1e' }} />
      </div>
      {empty ? (
        <div style={{ background: '#141414', border: '1px dashed #2a2a2a', borderRadius: 12, padding: 18, display: 'flex', alignItems: 'center', gap: 10, color: '#666', fontSize: 13 }}>
          <i className="ti ti-mood-empty" style={{ fontSize: 18 }} aria-hidden="true" />
          Пока нет тайтлов в этой категории — появятся, как только добавим подходящие.
        </div>
      ) : (
        <div className="anime-row">
          {items.map(a => (
            <AnimeCard key={a.id} anime={a} watched={watchedIds.has(a.id)} onHide={onHide ? () => onHide(a.id) : undefined} />
          ))}
        </div>
      )}
    </section>
  )
}

function HeroBlock({ anime }: { anime: Anime }) {
  const [saved, setSaved] = useState(false)
  const synced = useUserDataSync()
  useEffect(() => { setSaved(isBookmarked(anime.id)) }, [anime.id, synced])

  return (
    <section
      className="relative rounded-xl overflow-hidden mb-8 flex flex-col justify-end"
      style={{ minHeight: 'clamp(220px, 32vw, 380px)', background: '#1a1a1a' }}
    >
      <div className="absolute inset-0" style={{ backgroundImage: `url(${anime.cover})`, backgroundSize: 'cover', backgroundPosition: 'center top' }} />
      <div className="absolute inset-0" style={{ background: 'linear-gradient(to right, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.5) 55%, rgba(0,0,0,0.1) 100%)' }} />
      <div className="absolute bottom-0 left-0 right-0" style={{ height: 90, background: 'linear-gradient(to top, #0d0d0d, transparent)' }} />

      <div className="relative z-10 p-6 md:p-10">
        <div className="flex gap-2 flex-wrap mb-3">
          {anime.genre.map(g => (
            <span key={g} style={{ background: 'rgba(255,255,255,0.1)', color: '#ccc', fontSize: 11, padding: '3px 10px', borderRadius: 20, backdropFilter: 'blur(4px)' }}>{g}</span>
          ))}
          <span style={{ background: 'rgba(245,197,66,0.15)', color: '#f5c542', fontSize: 11, padding: '3px 10px', borderRadius: 20 }}>{scoreLabel(anime)}</span>
        </div>
        <h1 className="text-2xl md:text-4xl font-bold text-white mb-2">{anime.titleRu}</h1>
        <p className="text-sm text-[#bbb] mb-5 max-w-lg leading-relaxed hidden sm:block">{anime.description.length > 160 ? `${anime.description.slice(0, 160)}…` : anime.description}</p>
        <div className="flex gap-3 flex-wrap">
          <Link href={`/watch/${anime.id}`}
            style={{ background: '#fff', color: '#111', fontSize: 13, fontWeight: 600, padding: '8px 20px', borderRadius: 9, display: 'flex', alignItems: 'center', gap: 7, textDecoration: 'none' }}>
            <i className="ti ti-player-play" style={{ fontSize: 14 }} aria-hidden="true" /> Смотреть
          </Link>
          <button
            onClick={() => setSaved(toggleBookmark(anime.id))}
            style={{ background: saved ? '#fff' : 'rgba(255,255,255,0.1)', color: saved ? '#111' : '#fff', fontSize: 13, padding: '8px 18px', borderRadius: 9, border: 'none', cursor: 'pointer', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <i className={`ti ${saved ? 'ti-check' : 'ti-plus'}`} style={{ fontSize: 14 }} aria-hidden="true" /> {saved ? 'В списке' : 'В список'}
          </button>
        </div>
      </div>
    </section>
  )
}

function CustomBuilder({ onCreate, genres: allGenres }: { onCreate: (b: CatalogBlock) => void; genres: Genre[] }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [genres, setGenres] = useState<string[]>([])
  const [status, setStatus] = useState<StatusFilter>(undefined)

  const toggle = (arr: string[], setArr: (v: string[]) => void, v: string) =>
    setArr(arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v])

  // Живой счётчик: сколько тайтлов в каталоге подходит (запрос с задержкой)
  const [count, setCount] = useState<number | null>(null)
  const genresKey = genres.join('|')
  useEffect(() => {
    if (!open) return
    let alive = true
    const t = setTimeout(() => {
      countCatalog({ genres: genreIds(allGenres, genres), status })
        .then(n => { if (alive) setCount(n) })
        .catch(() => { if (alive) setCount(null) })
    }, 350)
    return () => { alive = false; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, genresKey, status, allGenres])
  const willBeEmpty = Boolean(genres.length || status) && count === 0
  const canCreate = name.trim().length > 0

  const create = () => {
    if (!canCreate) return
    onCreate({
      key: `custom-${Date.now()}`,
      type: 'custom',
      name: name.trim(),
      genres: genres.length ? genres : undefined,
      status,
    })
    setName(''); setGenres([]); setStatus(undefined); setOpen(false)
  }

  const chip = (active: boolean): React.CSSProperties => ({
    padding: '5px 11px', borderRadius: 20, fontSize: 12, cursor: 'pointer',
    border: 'none', fontFamily: 'Rubik, sans-serif', transition: 'all 0.12s',
    background: active ? '#fff' : '#242424',
    color: active ? '#111' : '#999',
    fontWeight: active ? 600 : 400,
  })

  if (!open) {
    return (
      <button onClick={() => setOpen(true)}
        className="mt-2 flex items-center gap-2 px-3 py-2 rounded-lg text-sm w-full justify-center transition-all"
        style={{ background: '#1f1f1f', color: '#aaa', border: '1px dashed #3a3a3a' }}>
        <i className="ti ti-wand" style={{ fontSize: 15 }} aria-hidden="true" /> Создать свою ленту
      </button>
    )
  }

  return (
    <div className="mt-3" style={{ background: '#1a1a1a', border: '1px solid #2a2a2a', borderRadius: 12, padding: 12 }}>
      <div className="flex items-center justify-between mb-3">
        <p style={{ color: '#ccc', fontSize: 13, fontWeight: 500 }}>Своя лента</p>
        <button onClick={() => setOpen(false)} style={{ color: '#666', background: 'none', border: 'none', cursor: 'pointer' }}>
          <i className="ti ti-x" style={{ fontSize: 16 }} aria-hidden="true" />
        </button>
      </div>

      <input
        value={name}
        onChange={e => setName(e.target.value)}
        placeholder="Название ленты (напр. «Экшн-романтика»)"
        style={{
          width: '100%', background: '#111', border: '1px solid #2a2a2a', borderRadius: 8,
          color: '#fff', fontSize: 13, padding: '9px 12px', outline: 'none', marginBottom: 12,
          fontFamily: 'Rubik, sans-serif',
        }}
      />

      <p style={{ color: '#666', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>Жанры</p>
      <div className="flex flex-wrap gap-1.5 mb-3">
        {allGenres.length === 0 && <span style={{ color: '#555', fontSize: 12 }}>Загружаем жанры…</span>}
        {allGenres.map(g => (
          <button key={g.id} style={chip(genres.includes(g.name))} onClick={() => toggle(genres, setGenres, g.name)}>{g.name}</button>
        ))}
      </div>

      <p style={{ color: '#666', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>Статус</p>
      <div className="flex flex-wrap gap-1.5 mb-3">
        <button style={chip(status === undefined)} onClick={() => setStatus(undefined)}>Любой</button>
        <button style={chip(status === 'ongoing')} onClick={() => setStatus('ongoing')}>Онгоинг</button>
        <button style={chip(status === 'finished')} onClick={() => setStatus('finished')}>Завершено</button>
      </div>

      {/* Живой счётчик + предупреждение (не блокирует создание) */}
      {willBeEmpty ? (
        <div style={{ background: '#2a1f12', border: '1px solid #5a4322', borderRadius: 8, padding: '8px 11px', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
          <i className="ti ti-alert-triangle" style={{ fontSize: 15, color: '#f5b942', flexShrink: 0 }} aria-hidden="true" />
          <span style={{ color: '#e0b873', fontSize: 12 }}>В каталоге пока нет таких тайтлов — лента будет пустой, с пометкой. Появятся — подтянутся сами.</span>
        </div>
      ) : (
        <p style={{ color: '#666', fontSize: 12, marginBottom: 10 }}>Подходит тайтлов: <span style={{ color: '#aaa' }}>{count ?? '…'}</span></p>
      )}

      <button onClick={create} disabled={!canCreate}
        className="w-full py-2 rounded-lg text-sm transition-all"
        style={{
          background: canCreate ? '#fff' : '#222',
          color: canCreate ? '#111' : '#555',
          border: 'none', cursor: canCreate ? 'pointer' : 'default',
          fontWeight: 600, fontFamily: 'Rubik, sans-serif',
        }}>
        Создать ленту
      </button>
    </div>
  )
}

function RandomSpotlight({ anime, onReroll }: { anime: Anime; onReroll: () => void }) {
  return (
    <section className="mb-8">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <h2 className="section-title" style={{ margin: 0, whiteSpace: 'nowrap' }}>Что посмотреть?</h2>
        <div style={{ flex: 1, height: 1, background: '#1e1e1e' }} />
      </div>
      <div className="relative rounded-xl overflow-hidden flex items-end" style={{ minHeight: 180 }}>
        <div className="absolute inset-0" style={{ backgroundImage: `url(${anime.cover})`, backgroundSize: 'cover', backgroundPosition: 'center top' }} />
        <div className="absolute inset-0" style={{ background: 'linear-gradient(to right, rgba(0,0,0,0.92), rgba(0,0,0,0.4))' }} />
        <div className="relative z-10 p-5 md:p-7">
          <p style={{ color: '#aaa', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 4 }}>
            {[...anime.genre.slice(0, 3), scoreLabel(anime)].join(' · ')}
          </p>
          <h3 className="text-xl md:text-2xl font-bold text-white mb-3">{anime.titleRu}</h3>
          <div className="flex gap-2 flex-wrap">
            <Link href={`/watch/${anime.id}`}
              style={{ background: '#fff', color: '#111', fontSize: 13, fontWeight: 600, padding: '8px 18px', borderRadius: 9, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 6 }}>
              <i className="ti ti-player-play" style={{ fontSize: 14 }} aria-hidden="true" /> Смотреть
            </Link>
            <button onClick={onReroll}
              style={{ background: 'rgba(255,255,255,0.12)', color: '#fff', fontSize: 13, padding: '8px 16px', borderRadius: 9, border: 'none', cursor: 'pointer', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <i className="ti ti-refresh" style={{ fontSize: 14 }} aria-hidden="true" /> Другое
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}

