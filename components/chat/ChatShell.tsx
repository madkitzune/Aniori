'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useChat } from './ChatProvider'
import Avatar from './Avatar'
import SettingsModal from './SettingsModal'
import NewDmModal from './NewDmModal'
import { displayName, PRESENCE_META, type Presence } from '@/lib/social/types'
import { hideConversation } from '@/lib/social/api'

export const C = {
  rail: '#0e0e10',
  side: '#151518',
  main: '#1b1b1f',
  line: '#26262c',
  hover: '#24242a',
  active: '#2c2c33',
  text: '#e4e4ea',
  muted: '#8d8d98',
}

export default function ChatShell({ children }: { children: React.ReactNode }) {
  const { setupError, ready } = useChat()
  return (
    <div className="flex overflow-hidden" style={{ height: 'calc(100vh - 72px)', background: C.main, color: C.text }}>
      <Rail />
      <Sidebar />
      <section className="flex-1 min-w-0 flex flex-col">
        {ready && setupError ? <SetupError text={setupError} /> : children}
      </section>
      <SettingsModal />
    </div>
  )
}

function SetupError({ text }: { text: string }) {
  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="max-w-md text-center">
        <p className="text-4xl mb-3">🛠️</p>
        <p className="text-white font-semibold mb-1">Мессенджер пока не подключён</p>
        <p className="text-sm" style={{ color: C.muted }}>{text}</p>
      </div>
    </div>
  )
}

/** Узкая полоска слева: домой, каталог, профиль */
function Rail() {
  const { conversations, friendships, meId } = useChat()
  const pathname = usePathname()
  const unread = conversations.reduce((n, c) => n + c.unread_count, 0)
    + friendships.filter(f => f.status === 'pending' && f.addressee_id === meId).length
  const onChat = pathname.startsWith('/chat')

  return (
    <nav className="hidden sm:flex flex-col items-center gap-2 py-3 flex-shrink-0" style={{ width: 72, background: C.rail }}>
      <RailButton href="/chat" active={onChat} label="Сообщения" badge={unread}>
        <i className="ti ti-message-circle-2 text-[22px]" />
      </RailButton>
      <div className="w-8 h-[2px] rounded-full my-1" style={{ background: C.line }} />
      <RailButton href="/catalog" label="Каталог"><i className="ti ti-movie text-[22px]" /></RailButton>
      <RailButton href="/profile" label="Профиль"><i className="ti ti-user text-[22px]" /></RailButton>
    </nav>
  )
}

function RailButton({ href, active, label, badge, children }: {
  href: string; active?: boolean; label: string; badge?: number; children: React.ReactNode
}) {
  return (
    <Link href={href} title={label} className="relative group flex items-center justify-center" style={{ width: 72 }}>
      <span
        className="absolute left-0 w-1 rounded-r-full bg-white transition-all"
        style={{ height: active ? 36 : 0, opacity: active ? 1 : 0 }}
      />
      <span
        className="w-12 h-12 flex items-center justify-center transition-all duration-200"
        style={{
          borderRadius: active ? 16 : 24,
          background: active ? '#5b5bd6' : '#1f1f24',
          color: active ? '#fff' : '#c9c9d1',
        }}
      >
        {children}
      </span>
      {!!badge && (
        <span className="absolute bottom-0 right-3 min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-bold flex items-center justify-center text-white"
          style={{ background: '#e5484d', boxShadow: `0 0 0 3px ${C.rail}` }}>
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </Link>
  )
}

function Sidebar() {
  const { conversations, profiles, presenceOf, friendships, meId, db, refreshConversations } = useChat()
  const pathname = usePathname()
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [newDm, setNewDm] = useState(false)
  const pending = friendships.filter(f => f.status === 'pending' && f.addressee_id === meId).length
  const q = query.trim().toLowerCase()

  const list = conversations.filter(c => {
    if (!q) return true
    const p = profiles[c.other_id]
    return p && (p.username.toLowerCase().includes(q) || p.display_name.toLowerCase().includes(q))
  })

  const hide = async (id: string) => {
    await hideConversation(db, id, meId).catch(() => {})
    await refreshConversations().catch(() => {})
    if (pathname === `/chat/${id}`) router.push('/chat')
  }

  return (
    <aside
      className={`${pathname === '/chat' ? 'flex' : 'hidden md:flex'} flex-col flex-shrink-0 w-full md:w-60`}
      style={{ background: C.side }}
    >
      <div className="h-12 px-2.5 flex items-center flex-shrink-0" style={{ borderBottom: `1px solid ${C.rail}` }}>
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Найти беседу"
          className="w-full text-[13px] px-2 py-1.5 rounded outline-none"
          style={{ background: C.rail, color: C.text }}
        />
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-2 chat-scroll">
        <SideLink href="/chat" active={pathname === '/chat'} icon="ti-users" label="Друзья" badge={pending} />
        <SideLink href="/catalog" icon="ti-movie" label="Каталог аниме" />

        <div className="flex items-center justify-between mt-4 mb-1 px-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: C.muted }}>Личные сообщения</span>
          <button onClick={() => setNewDm(true)} title="Новое сообщение" className="text-lg leading-none hover:text-white" style={{ color: C.muted }}>+</button>
        </div>

        {list.length === 0 && (
          <p className="text-xs px-2 py-3 leading-relaxed" style={{ color: C.muted }}>
            {q ? 'Ничего не найдено.' : 'Здесь появятся ваши переписки. Добавьте друга и напишите ему!'}
          </p>
        )}

        {list.map(c => {
          const p = profiles[c.other_id]
          const active = pathname === `/chat/${c.conversation_id}`
          const unread = c.unread_count > 0
          return (
            <div key={c.conversation_id} className="group relative">
              <Link
                href={`/chat/${c.conversation_id}`}
                className="flex items-center gap-3 px-2 py-1.5 rounded-md transition-colors"
                style={{ background: active ? C.active : undefined }}
                onMouseEnter={e => { if (!active) e.currentTarget.style.background = C.hover }}
                onMouseLeave={e => { if (!active) e.currentTarget.style.background = '' }}
              >
                <Avatar profile={p} size={32} presence={presenceOf(c.other_id)} ringColor={active ? C.active : C.side} />
                <div className="min-w-0 flex-1 pr-4">
                  <p className="text-[15px] truncate" style={{ color: active || unread ? '#fff' : C.muted, fontWeight: unread ? 600 : 500 }}>
                    {displayName(p)}
                  </p>
                  {p?.custom_status && <p className="text-xs truncate" style={{ color: C.muted }}>{p.custom_status_emoji} {p.custom_status}</p>}
                </div>
                {unread && (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-bold flex items-center justify-center text-white group-hover:hidden"
                    style={{ background: '#e5484d' }}>
                    {c.unread_count > 99 ? '99+' : c.unread_count}
                  </span>
                )}
              </Link>
              <button
                onClick={() => hide(c.conversation_id)}
                title="Скрыть беседу"
                className="absolute right-2 top-1/2 -translate-y-1/2 hidden group-hover:block text-base leading-none hover:text-white"
                style={{ color: C.muted }}
              >
                ×
              </button>
            </div>
          )
        })}
      </div>

      <UserPanel />
      {newDm && <NewDmModal onClose={() => setNewDm(false)} />}
    </aside>
  )
}

function SideLink({ href, active, icon, label, badge }: { href: string; active?: boolean; icon: string; label: string; badge?: number }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 px-2 h-10 rounded-md transition-colors mb-0.5"
      style={{ background: active ? C.active : undefined, color: active ? '#fff' : C.muted }}
      onMouseEnter={e => { if (!active) { e.currentTarget.style.background = C.hover; e.currentTarget.style.color = C.text } }}
      onMouseLeave={e => { if (!active) { e.currentTarget.style.background = ''; e.currentTarget.style.color = C.muted } }}
    >
      <i className={`ti ${icon} text-[20px] w-8 text-center`} />
      <span className="text-[15px] font-medium flex-1">{label}</span>
      {!!badge && (
        <span className="min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-bold flex items-center justify-center text-white" style={{ background: '#e5484d' }}>
          {badge}
        </span>
      )}
    </Link>
  )
}

/** Панель внизу: аватар, имя, статус, кнопка настроек */
function UserPanel() {
  const { me, meId, presenceOf, openSettings, setPresence } = useChat()
  const [menu, setMenu] = useState(false)
  const chosen: Presence = me && me.presence !== 'offline' ? me.presence : 'online'

  return (
    <div className="relative h-[52px] px-2 flex items-center gap-2 flex-shrink-0" style={{ background: '#111114' }}>
      <button
        onClick={() => setMenu(v => !v)}
        className="flex items-center gap-2 min-w-0 flex-1 px-1 py-1 rounded-md hover:bg-white/5 text-left"
        title="Сменить статус"
      >
        <Avatar profile={me} size={32} presence={presenceOf(meId)} ringColor="#111114" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white truncate leading-tight">{displayName(me)}</p>
          <p className="text-xs truncate leading-tight" style={{ color: C.muted }}>
            {me?.custom_status ? `${me.custom_status_emoji} ${me.custom_status}` : PRESENCE_META[chosen].label}
          </p>
        </div>
      </button>
      <button onClick={() => openSettings('profile')} title="Настройки пользователя"
        className="w-8 h-8 rounded-md flex items-center justify-center hover:bg-white/5 hover:text-white" style={{ color: C.muted }}>
        <i className="ti ti-settings text-[20px]" />
      </button>

      {menu && (
        <>
          <div className="fixed inset-0 z-[1100]" onMouseDown={() => setMenu(false)} />
          <div className="absolute bottom-[58px] left-2 z-[1101] w-[260px] rounded-lg p-1.5 shadow-2xl chat-pop" style={{ background: '#0f0f12', border: `1px solid ${C.line}` }}>
            {(['online', 'idle', 'dnd', 'invisible'] as Presence[]).map(p => (
              <button key={p}
                onClick={() => { setPresence(p); setMenu(false) }}
                className="w-full flex items-start gap-3 px-2 py-2 rounded hover:bg-[#5b5bd6] group text-left">
                <span className="mt-1 w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: PRESENCE_META[p].color }} />
                <span className="min-w-0">
                  <span className="block text-sm text-white">{PRESENCE_META[p].label}{chosen === p && ' ✓'}</span>
                  {PRESENCE_META[p].hint && <span className="block text-xs group-hover:text-white/80" style={{ color: C.muted }}>{PRESENCE_META[p].hint}</span>}
                </span>
              </button>
            ))}
            <div className="h-px my-1" style={{ background: C.line }} />
            <button onClick={() => { openSettings('status'); setMenu(false) }}
              className="w-full flex items-center gap-3 px-2 py-2 rounded hover:bg-[#5b5bd6] text-sm text-white text-left">
              <span>😊</span> {me?.custom_status ? 'Изменить свой статус' : 'Задать свой статус'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
