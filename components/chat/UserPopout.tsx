'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useChat } from './ChatProvider'
import ProfileCard, { Popout } from './ProfileCard'
import * as api from '@/lib/social/api'
import type { Friendship } from '@/lib/social/types'

export type Relation = 'self' | 'friend' | 'incoming' | 'outgoing' | 'blocked' | 'none'

export function relationOf(friendships: Friendship[], meId: string, userId: string): { rel: Relation; f?: Friendship } {
  if (userId === meId) return { rel: 'self' }
  const f = friendships.find(x => x.requester_id === userId || x.addressee_id === userId)
  if (!f) return { rel: 'none' }
  if (f.status === 'accepted') return { rel: 'friend', f }
  if (f.status === 'blocked') return { rel: 'blocked', f }
  return { rel: f.requester_id === meId ? 'outgoing' : 'incoming', f }
}

export function Btn({ children, onClick, variant = 'primary', disabled, title }: {
  children: React.ReactNode
  onClick?: () => void
  variant?: 'primary' | 'secondary' | 'danger' | 'success'
  disabled?: boolean
  title?: string
}) {
  const styles = {
    primary:   { background: '#5b5bd6', color: '#fff' },
    secondary: { background: '#2e2e35', color: '#e4e4ea' },
    danger:    { background: '#c4373c', color: '#fff' },
    success:   { background: '#2f9e6a', color: '#fff' },
  }[variant]
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="text-sm font-medium px-3 py-1.5 rounded-md transition-[filter,opacity] hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed"
      style={styles}
    >
      {children}
    </button>
  )
}

/** Кнопки действий с пользователем в зависимости от того, кем он нам приходится */
export function RelationActions({ userId, onDone, compact }: { userId: string; onDone?: () => void; compact?: boolean }) {
  const { db, meId, friendships, refreshFriendships, openSettings, profiles } = useChat()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const { rel, f } = relationOf(friendships, meId, userId)

  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true); setErr(null)
    try {
      await fn()
      await refreshFriendships()
      after?.()
    } catch (e) {
      setErr(api.humanError(e))
    } finally {
      setBusy(false)
    }
  }

  const message = () => run(async () => {
    const id = await api.openDm(db, userId)
    router.push(`/chat/${id}`)
  }, onDone)

  let buttons: React.ReactNode = null
  switch (rel) {
    case 'self':
      buttons = <Btn variant="secondary" onClick={() => { openSettings('profile'); onDone?.() }}>✏️ Редактировать профиль</Btn>
      break
    case 'friend':
      buttons = <>
        <Btn onClick={message} disabled={busy}>💬 Написать</Btn>
        {!compact && <Btn variant="secondary" onClick={() => run(() => api.removeFriend(db, userId))} disabled={busy}>Удалить из друзей</Btn>}
      </>
      break
    case 'incoming':
      buttons = <>
        <Btn variant="success" onClick={() => run(() => api.respondFriendRequest(db, f!.id, true))} disabled={busy}>Принять заявку</Btn>
        <Btn variant="secondary" onClick={() => run(() => api.respondFriendRequest(db, f!.id, false))} disabled={busy}>Отклонить</Btn>
      </>
      break
    case 'outgoing':
      buttons = <Btn variant="secondary" onClick={() => run(() => api.removeFriend(db, userId))} disabled={busy}>Отменить заявку</Btn>
      break
    case 'blocked':
      buttons = <Btn variant="secondary" onClick={() => run(() => api.removeFriend(db, userId))} disabled={busy}>Разблокировать</Btn>
      break
    case 'none':
      buttons = <Btn onClick={() => run(() => api.sendFriendRequest(db, profiles[userId]?.username ?? ''))} disabled={busy}>Добавить в друзья</Btn>
      break
  }

  return (
    <div className="flex flex-col gap-1.5 w-full">
      <div className="flex gap-2 flex-wrap">
        {buttons}
        {!compact && rel !== 'self' && rel !== 'blocked' && (
          <Btn variant="secondary" title="Заблокировать" onClick={() => run(() => api.blockUser(db, userId))} disabled={busy}>🚫</Btn>
        )}
      </div>
      {err && <p className="text-xs" style={{ color: '#f87171' }}>{err}</p>}
    </div>
  )
}

export default function UserPopout({ userId, anchor, onClose }: { userId: string; anchor: DOMRect; onClose: () => void }) {
  const { profiles, presenceOf } = useChat()
  const p = profiles[userId]
  if (!p) return null
  return (
    <Popout anchor={anchor} onClose={onClose}>
      <ProfileCard profile={p} presence={presenceOf(userId)} actions={<RelationActions userId={userId} onDone={onClose} />} />
    </Popout>
  )
}
