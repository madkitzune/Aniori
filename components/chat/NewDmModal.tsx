'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useChat } from './ChatProvider'
import Avatar from './Avatar'
import * as api from '@/lib/social/api'
import { displayName } from '@/lib/social/types'

/** Выбор друга, чтобы начать с ним переписку */
export default function NewDmModal({ onClose }: { onClose: () => void }) {
  const { db, meId, friendships, profiles, presenceOf } = useChat()
  const router = useRouter()
  const [q, setQ] = useState('')
  const [err, setErr] = useState<string | null>(null)

  const friends = friendships
    .filter(f => f.status === 'accepted')
    .map(f => (f.requester_id === meId ? f.addressee_id : f.requester_id))
    .map(id => profiles[id])
    .filter(Boolean)
    .filter(p => !q.trim() || displayName(p).toLowerCase().includes(q.trim().toLowerCase()) || p.username.toLowerCase().includes(q.trim().toLowerCase()))

  const open = async (id: string) => {
    try {
      const conv = await api.openDm(db, id)
      onClose()
      router.push(`/chat/${conv}`)
    } catch (e) {
      setErr(api.humanError(e))
    }
  }

  return (
    <div className="fixed inset-0 z-[1200] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.7)' }} onMouseDown={onClose}>
      <div className="w-full max-w-md rounded-xl p-4 chat-pop" style={{ background: '#1b1b1f' }} onMouseDown={e => e.stopPropagation()}>
        <p className="text-white text-lg font-semibold">Выберите друга</p>
        <p className="text-sm mb-3" style={{ color: '#8d8d98' }}>Начните личную переписку</p>
        <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Имя друга"
          className="w-full px-3 py-2 rounded-md outline-none text-sm mb-3" style={{ background: '#0e0e10', color: '#fff' }} />
        <div className="max-h-72 overflow-y-auto flex flex-col gap-0.5 chat-scroll">
          {friends.length === 0 && <p className="text-sm py-6 text-center" style={{ color: '#8d8d98' }}>Друзей пока нет. Добавьте кого-нибудь во вкладке «Друзья».</p>}
          {friends.map(p => (
            <button key={p.id} onClick={() => open(p.id)} className="flex items-center gap-3 px-2 py-2 rounded-md hover:bg-white/5 text-left">
              <Avatar profile={p} size={32} presence={presenceOf(p.id)} ringColor="#1b1b1f" />
              <span className="text-white text-sm font-medium">{displayName(p)}</span>
              <span className="text-xs" style={{ color: '#8d8d98' }}>{p.username}</span>
            </button>
          ))}
        </div>
        {err && <p className="text-xs mt-2" style={{ color: '#f87171' }}>{err}</p>}
      </div>
    </div>
  )
}
