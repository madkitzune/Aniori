'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useChat } from './ChatProvider'
import Avatar from './Avatar'
import UserPopout from './UserPopout'
import { C } from './ChatShell'
import * as api from '@/lib/social/api'
import { displayName, PRESENCE_META, type Friendship } from '@/lib/social/types'
import { lastSeenText } from './ProfileCard'

type Tab = 'online' | 'all' | 'pending' | 'blocked' | 'add'

const TABS: { id: Exclude<Tab, 'add'>; label: string }[] = [
  { id: 'online', label: 'В сети' },
  { id: 'all', label: 'Все' },
  { id: 'pending', label: 'Ожидание' },
  { id: 'blocked', label: 'Заблокированные' },
]

export default function FriendsView() {
  const { friendships, meId, ready } = useChat()
  const [tab, setTab] = useState<Tab>('online')
  const pending = friendships.filter(f => f.status === 'pending' && f.addressee_id === meId).length

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <header className="h-12 px-4 flex items-center gap-4 flex-shrink-0 overflow-x-auto" style={{ borderBottom: `1px solid ${C.rail}` }}>
        <span className="flex items-center gap-2 text-white font-semibold whitespace-nowrap">
          <i className="ti ti-users text-[20px]" style={{ color: C.muted }} /> Друзья
        </span>
        <span className="w-px h-6" style={{ background: C.line }} />
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className="px-2 py-0.5 rounded text-[15px] font-medium whitespace-nowrap flex items-center gap-1.5 transition-colors"
            style={{ background: tab === t.id ? C.active : undefined, color: tab === t.id ? '#fff' : C.muted }}>
            {t.label}
            {t.id === 'pending' && pending > 0 && (
              <span className="min-w-[16px] h-4 px-1 rounded-full text-[11px] font-bold text-white flex items-center justify-center" style={{ background: '#e5484d' }}>{pending}</span>
            )}
          </button>
        ))}
        <button onClick={() => setTab('add')}
          className="px-2 py-0.5 rounded text-[15px] font-medium whitespace-nowrap transition-colors"
          style={tab === 'add' ? { color: '#3fbf7f' } : { background: '#2f9e6a', color: '#fff' }}>
          Добавить в друзья
        </button>
      </header>

      <div className="flex-1 overflow-y-auto chat-scroll">
        {!ready ? <ListSkeleton /> : tab === 'add' ? <AddFriend /> : <FriendList tab={tab} />}
      </div>
    </div>
  )
}

function AddFriend() {
  const { db, refreshFriendships } = useChat()
  const [name, setName] = useState('')
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const username = name.trim().replace(/^@/, '')
    if (!username) return
    setBusy(true); setState(null)
    try {
      const res = await api.sendFriendRequest(db, username)
      const text = {
        sent: `Заявка отправлена пользователю ${username}.`,
        accepted: `Готово! Вы с ${username} теперь друзья.`,
        already_friends: `Вы уже дружите с ${username}.`,
        already_sent: `Вы уже отправили заявку ${username}.`,
      }[res]
      setState({ ok: true, text })
      setName('')
      await refreshFriendships()
    } catch (err) {
      setState({ ok: false, text: api.humanError(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="px-6 py-5" style={{ borderBottom: `1px solid ${C.line}` }}>
      <p className="text-white font-semibold uppercase text-base mb-1">Добавить в друзья</p>
      <p className="text-sm mb-4" style={{ color: C.muted }}>Вы можете добавить друга по его имени пользователя в Aniori.</p>
      <form onSubmit={submit}
        className="flex items-center gap-3 rounded-lg px-3 py-2"
        style={{ background: C.rail, border: `1px solid ${state ? (state.ok ? '#2f9e6a' : '#c4373c') : C.line}` }}>
        <input
          autoFocus
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="Введите имя пользователя"
          maxLength={33}
          className="flex-1 bg-transparent outline-none text-[15px] py-1.5 text-white"
        />
        <button type="submit" disabled={busy || !name.trim()}
          className="text-sm font-medium px-4 py-2 rounded-md text-white disabled:opacity-50"
          style={{ background: '#5b5bd6' }}>
          Отправить заявку
        </button>
      </form>
      {state && <p className="text-sm mt-2" style={{ color: state.ok ? '#3fbf7f' : '#f87171' }}>{state.text}</p>}
    </div>
  )
}

function FriendList({ tab }: { tab: Exclude<Tab, 'add'> }) {
  const { friendships, meId, profiles, presenceOf, db, refreshFriendships } = useChat()
  const router = useRouter()
  const [q, setQ] = useState('')
  const [pop, setPop] = useState<{ id: string; rect: DOMRect } | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const other = (f: Friendship) => (f.requester_id === meId ? f.addressee_id : f.requester_id)

  let rows = friendships.filter(f => {
    if (tab === 'online') return f.status === 'accepted' && presenceOf(other(f)) !== 'offline'
    if (tab === 'all') return f.status === 'accepted'
    if (tab === 'pending') return f.status === 'pending'
    return f.status === 'blocked' && f.requester_id === meId
  })
  const query = q.trim().toLowerCase()
  if (query) rows = rows.filter(f => {
    const p = profiles[other(f)]
    return p && (p.username.toLowerCase().includes(query) || p.display_name.toLowerCase().includes(query))
  })
  rows.sort((a, b) => displayName(profiles[other(a)]).localeCompare(displayName(profiles[other(b)]), 'ru'))

  const act = async (fn: () => Promise<unknown>) => {
    setErr(null)
    try { await fn(); await refreshFriendships() } catch (e) { setErr(api.humanError(e)) }
  }

  const message = (id: string) => act(async () => router.push(`/chat/${await api.openDm(db, id)}`))

  const title = {
    online: `В сети — ${rows.length}`,
    all: `Все друзья — ${rows.length}`,
    pending: `Ожидание — ${rows.length}`,
    blocked: `Заблокированные — ${rows.length}`,
  }[tab]

  const empty = {
    online: 'Сейчас никого из друзей нет в сети.',
    all: 'Друзей пока нет. Нажмите «Добавить в друзья» и введите имя пользователя.',
    pending: 'Заявок пока нет.',
    blocked: 'Вы никого не заблокировали.',
  }[tab]

  return (
    <div className="px-6 pt-4 pb-6">
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Поиск"
        className="w-full px-3 py-2 rounded-md outline-none text-[15px] mb-4" style={{ background: C.rail, color: '#fff' }} />
      <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: C.muted }}>{title}</p>
      {err && <p className="text-sm mb-2" style={{ color: '#f87171' }}>{err}</p>}

      {rows.length === 0 && (
        <div className="py-16 text-center">
          <p className="text-5xl mb-4 opacity-60">🌙</p>
          <p className="text-sm" style={{ color: C.muted }}>{empty}</p>
        </div>
      )}

      {rows.map(f => {
        const id = other(f)
        const p = profiles[id]
        const presence = presenceOf(id)
        const incoming = f.status === 'pending' && f.addressee_id === meId
        const sub =
          f.status === 'pending' ? (incoming ? 'Входящая заявка в друзья' : 'Исходящая заявка в друзья')
          : f.status === 'blocked' ? 'Заблокирован'
          : p?.custom_status ? `${p.custom_status_emoji} ${p.custom_status}`
          : presence === 'offline' && p ? lastSeenText(p.last_seen_at)
          : PRESENCE_META[presence].label

        return (
          <div key={f.id}
            className="group flex items-center gap-3 px-2 py-2.5 rounded-lg cursor-pointer transition-colors hover:bg-white/[0.04]"
            style={{ borderTop: `1px solid ${C.line}` }}
            onClick={e => f.status === 'accepted' ? message(id) : setPop({ id, rect: e.currentTarget.getBoundingClientRect() })}
          >
            <button onClick={e => { e.stopPropagation(); setPop({ id, rect: e.currentTarget.getBoundingClientRect() }) }}>
              <Avatar profile={p} size={36} presence={f.status === 'accepted' ? presence : null} ringColor={C.main} />
            </button>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold text-white truncate">
                {displayName(p)} <span className="font-normal text-sm hidden group-hover:inline" style={{ color: C.muted }}>{p?.username}</span>
              </p>
              <p className="text-[13px] truncate" style={{ color: C.muted }}>{sub}</p>
            </div>
            <div className="flex gap-2" onClick={e => e.stopPropagation()}>
              {f.status === 'accepted' && <>
                <RoundBtn icon="ti-message-circle-2" title="Написать" onClick={() => message(id)} />
                <RoundBtn icon="ti-user-minus" title="Удалить из друзей" danger onClick={() => act(() => api.removeFriend(db, id))} />
              </>}
              {incoming && <>
                <RoundBtn icon="ti-check" title="Принять" success onClick={() => act(() => api.respondFriendRequest(db, f.id, true))} />
                <RoundBtn icon="ti-x" title="Отклонить" danger onClick={() => act(() => api.respondFriendRequest(db, f.id, false))} />
              </>}
              {f.status === 'pending' && !incoming && (
                <RoundBtn icon="ti-x" title="Отменить" danger onClick={() => act(() => api.removeFriend(db, id))} />
              )}
              {f.status === 'blocked' && (
                <RoundBtn icon="ti-lock-open" title="Разблокировать" onClick={() => act(() => api.removeFriend(db, id))} />
              )}
            </div>
          </div>
        )
      })}

      {pop && <UserPopout userId={pop.id} anchor={pop.rect} onClose={() => setPop(null)} />}
    </div>
  )
}

function RoundBtn({ icon, title, onClick, danger, success }: { icon: string; title: string; onClick: () => void; danger?: boolean; success?: boolean }) {
  return (
    <button onClick={onClick} title={title}
      className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${danger ? 'hover:text-[#f87171]' : success ? 'hover:text-[#3fbf7f]' : 'hover:text-white'}`}
      style={{ background: C.side, color: C.muted }}>
      <i className={`ti ${icon} text-[18px]`} />
    </button>
  )
}

function ListSkeleton() {
  return (
    <div className="px-6 pt-16 flex flex-col gap-4">
      {[0, 1, 2, 3].map(i => (
        <div key={i} className="flex items-center gap-3 animate-pulse">
          <div className="w-9 h-9 rounded-full" style={{ background: C.hover }} />
          <div className="flex-1">
            <div className="h-3 w-32 rounded mb-2" style={{ background: C.hover }} />
            <div className="h-2.5 w-20 rounded" style={{ background: C.hover }} />
          </div>
        </div>
      ))}
    </div>
  )
}
