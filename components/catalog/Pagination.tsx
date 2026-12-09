import Link from 'next/link'

interface Props {
  page: number
  totalPages: number
  /** Готовые параметры URL без page */
  baseParams: URLSearchParams
}

/** Номера страниц вокруг текущей: 1 … 4 5 [6] 7 8 … 40 */
function pageWindow(page: number, total: number): (number | '…')[] {
  const out: (number | '…')[] = []
  const from = Math.max(2, page - 2)
  const to = Math.min(total - 1, page + 2)
  out.push(1)
  if (from > 2) out.push('…')
  for (let i = from; i <= to; i++) out.push(i)
  if (to < total - 1) out.push('…')
  if (total > 1) out.push(total)
  return out
}

export default function Pagination({ page, totalPages, baseParams }: Props) {
  if (totalPages <= 1) return null

  const href = (p: number) => {
    const params = new URLSearchParams(baseParams)
    if (p > 1) params.set('page', String(p))
    else params.delete('page')
    const s = params.toString()
    return `/catalog${s ? `?${s}` : ''}`
  }

  const base: React.CSSProperties = {
    minWidth: 38, height: 38, padding: '0 10px', borderRadius: 9,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    fontSize: 13, textDecoration: 'none', border: '1px solid #262626',
    background: '#1a1a1a', color: '#999', fontFamily: 'Rubik, sans-serif',
  }
  const active: React.CSSProperties = { ...base, background: '#fff', color: '#111', borderColor: '#fff', fontWeight: 600 }
  const disabled: React.CSSProperties = { ...base, opacity: 0.35, pointerEvents: 'none' }

  return (
    <nav aria-label="Страницы" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginTop: 28 }}>
      <Link href={href(page - 1)} style={page <= 1 ? disabled : base} aria-label="Назад">
        <i className="ti ti-chevron-left" aria-hidden="true" />
      </Link>
      {pageWindow(page, totalPages).map((p, i) =>
        p === '…' ? (
          <span key={`gap-${i}`} style={{ ...base, border: 'none', background: 'none' }}>…</span>
        ) : (
          <Link key={p} href={href(p)} style={p === page ? active : base} aria-current={p === page ? 'page' : undefined}>
            {p}
          </Link>
        ),
      )}
      <Link href={href(page + 1)} style={page >= totalPages ? disabled : base} aria-label="Вперёд">
        <i className="ti ti-chevron-right" aria-hidden="true" />
      </Link>
    </nav>
  )
}
