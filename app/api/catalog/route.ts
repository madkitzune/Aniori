import { NextRequest, NextResponse } from 'next/server'
import { parseCatalogParams } from '@/lib/catalog/query'
import { getCatalogPage, getGenres, getRandom, getSuggestions, lookupMany } from '@/lib/catalog/service'

// GET /api/catalog                     — страница каталога (те же параметры, что у /catalog)
// GET /api/catalog?mode=genres         — список жанров
// GET /api/catalog?mode=suggest&q=…    — подсказки для поиска
// GET /api/catalog?mode=lookup&ids=a,b — тайтлы по id (закладки)
// GET /api/catalog?mode=random         — случайный тайтл

const cached = (body: unknown, seconds: number) =>
  NextResponse.json(body, {
    headers: { 'Cache-Control': `public, s-maxage=${seconds}, stale-while-revalidate=${seconds * 6}` },
  })

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const mode = sp.get('mode') ?? 'list'

  switch (mode) {
    case 'genres':
      return cached({ genres: await getGenres() }, 3600)

    case 'suggest': {
      const q = (sp.get('q') ?? '').trim().slice(0, 100)
      if (q.length < 2) return cached({ items: [] }, 300)
      return cached({ items: await getSuggestions(q) }, 300)
    }

    case 'lookup': {
      const ids = (sp.get('ids') ?? '').split(',').map(s => s.trim()).filter(Boolean)
      if (!ids.length) return cached({ items: [] }, 60)
      return cached({ items: await lookupMany(ids) }, 600)
    }

    case 'random':
      return NextResponse.json({ item: await getRandom() }, { headers: { 'Cache-Control': 'no-store' } })

    case 'list': {
      const q = parseCatalogParams(sp)
      const genres = q.genres?.length ? await getGenres() : []
      return cached(await getCatalogPage(q, genres), 600)
    }

    default:
      return NextResponse.json({ error: 'unknown_mode' }, { status: 400 })
  }
}
