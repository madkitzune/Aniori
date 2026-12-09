'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import {
  Genre, SORT_OPTIONS, TYPE_OPTIONS, SEASON_OPTIONS, STATUS_OPTIONS,
  parseCatalogParams, buildCatalogParams, CatalogQuery,
} from '@/lib/catalog/query'

interface Props {
  genres: Genre[]
}

const CURRENT_YEAR = new Date().getFullYear()
const YEARS = Array.from({ length: CURRENT_YEAR + 1 - 1970 + 1 }, (_, i) => CURRENT_YEAR + 1 - i)
const GENRES_COLLAPSED = 14

export default function CatalogFilters({ genres }: Props) {
  const router = useRouter()
  const params = useSearchParams()
  const q = parseCatalogParams(params)
  const [showAllGenres, setShowAllGenres] = useState(false)

  const apply = (patch: Partial<CatalogQuery>) => {
    // Любое изменение фильтра — обратно на первую страницу
    const next = buildCatalogParams({ ...q, ...patch, page: 1, limit: undefined })
    router.push(`/catalog${next.toString() ? `?${next}` : ''}`)
  }

  const toggleIn = <T,>(arr: T[] | undefined, v: T) =>
    arr?.includes(v) ? arr.filter(x => x !== v) : [...(arr ?? []), v]

  const activeCount =
    (q.genres?.length ?? 0) + (q.types?.length ?? 0) + (q.seasons?.length ?? 0) +
    (q.status ? 1 : 0) + (q.fromYear ? 1 : 0) + (q.toYear ? 1 : 0)

  const chip = (active: boolean): React.CSSProperties => ({
    padding: '5px 12px', borderRadius: 20, fontSize: 12, cursor: 'pointer',
    border: active ? '1px solid #fff' : '1px solid #2a2a2a',
    background: active ? '#fff' : '#1a1a1a',
    color: active ? '#111' : '#999',
    fontWeight: active ? 600 : 400,
    fontFamily: 'Rubik, sans-serif', whiteSpace: 'nowrap', transition: 'all 0.12s',
  })

  const select: React.CSSProperties = {
    background: '#1a1a1a', color: '#ddd', border: '1px solid #2a2a2a', borderRadius: 9,
    padding: '7px 10px', fontSize: 13, fontFamily: 'Rubik, sans-serif', outline: 'none', cursor: 'pointer',
  }

  const label: React.CSSProperties = {
    color: '#666', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6,
  }

  const visibleGenres = showAllGenres ? genres : genres.slice(0, GENRES_COLLAPSED)
  // Выбранные жанры всегда видны, даже если свёрнуты
  const extraSelected = showAllGenres
    ? []
    : genres.slice(GENRES_COLLAPSED).filter(g => q.genres?.includes(g.id))

  return (
    <div style={{ background: 'rgba(20,20,20,0.85)', border: '1px solid #1f1f1f', borderRadius: 14, padding: 14, marginBottom: 20, backdropFilter: 'blur(6px)' }}>
      {/* Сортировка, статус, годы */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end', marginBottom: 14 }}>
        <div>
          <p style={label}>Сортировка</p>
          <select style={select} value={q.sort ?? 'fresh'} onChange={e => apply({ sort: e.target.value as CatalogQuery['sort'] })}>
            {SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div>
          <p style={label}>Статус</p>
          <select style={select} value={q.status ?? ''} onChange={e => apply({ status: (e.target.value || undefined) as CatalogQuery['status'] })}>
            <option value="">Любой</option>
            {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div>
          <p style={label}>Год</p>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <select style={select} value={q.fromYear ?? ''} onChange={e => apply({ fromYear: e.target.value ? Number(e.target.value) : undefined })} aria-label="Год от">
              <option value="">от</option>
              {YEARS.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
            <span style={{ color: '#555' }}>—</span>
            <select style={select} value={q.toYear ?? ''} onChange={e => apply({ toYear: e.target.value ? Number(e.target.value) : undefined })} aria-label="Год до">
              <option value="">до</option>
              {YEARS.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        </div>
        {activeCount > 0 && (
          <button
            onClick={() => apply({ genres: [], types: [], seasons: [], status: undefined, fromYear: undefined, toYear: undefined })}
            style={{ ...select, color: '#e88', marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <i className="ti ti-filter-off" style={{ fontSize: 14 }} aria-hidden="true" /> Сбросить ({activeCount})
          </button>
        )}
      </div>

      {/* Тип и сезон */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, marginBottom: 14 }}>
        <div>
          <p style={label}>Тип</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {TYPE_OPTIONS.map(o => (
              <button key={o.value} style={chip(!!q.types?.includes(o.value))} onClick={() => apply({ types: toggleIn(q.types, o.value) })}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p style={label}>Сезон</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {SEASON_OPTIONS.map(o => (
              <button key={o.value} style={chip(!!q.seasons?.includes(o.value))} onClick={() => apply({ seasons: toggleIn(q.seasons, o.value) })}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Жанры */}
      {genres.length > 0 && (
        <div>
          <p style={label}>Жанры</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {[...visibleGenres, ...extraSelected].map(g => (
              <button key={g.id} style={chip(!!q.genres?.includes(g.id))} onClick={() => apply({ genres: toggleIn(q.genres, g.id) })}>
                {g.name}
              </button>
            ))}
            {genres.length > GENRES_COLLAPSED && (
              <button
                onClick={() => setShowAllGenres(v => !v)}
                style={{ ...chip(false), borderStyle: 'dashed', color: '#777' }}
              >
                {showAllGenres ? 'Свернуть' : `Ещё ${genres.length - GENRES_COLLAPSED}`}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
