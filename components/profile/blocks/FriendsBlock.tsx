'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { fetchFriendships, fetchProfiles } from '@/lib/social/api'
import { displayName, type PublicProfile } from '@/lib/social/types'
import Avatar from '@/components/chat/Avatar'
import { lastSeenText } from '@/components/chat/ProfileCard'

const SHOW = 5
const ONLINE_WINDOW_MS = 3 * 60 * 1000

// Блок профиля: настоящие друзья из базы. Онлайн определяется по last_seen_at
// (точный статус в реальном времени показывается в мессенджере).
export default function FriendsBlock() {
  const [friends, setFriends] = useState<PublicProfile[] | null>(null)
  const [pending, setPending] = useState(0)
  const [loadedAt, setLoadedAt] = useState(0)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const db = createClient()
        const { data } = await db.auth.getSession()
        const me = data.session?.user.id
        if (!me) { if (alive) setFriends([]); return }
        const rows = await fetchFriendships(db)
        const ids = rows.filter(r => r.status === 'accepted').map(r => (r.requester_id === me ? r.addressee_id : r.requester_id))
        const profiles = await fetchProfiles(db, ids)
        if (!alive) return
        profiles.sort((a, b) => new Date(b.last_seen_at).getTime() - new Date(a.last_seen_at).getTime())
        setLoadedAt(Date.now())
        setFriends(profiles)
        setPending(rows.filter(r => r.status === 'pending' && r.addressee_id === me).length)
      } catch {
        if (alive) setFriends([])
      }
    })()
    return () => { alive = false }
  }, [])

  const isOnline = (p: PublicProfile) =>
    p.presence !== 'offline' && loadedAt - new Date(p.last_seen_at).getTime() < ONLINE_WINDOW_MS

  return (
    <Link href="/chat" className="rounded-2xl h-full p-4 flex flex-col group" style={{ background: '#1e1e1e', minHeight: 120 }}>
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs uppercase tracking-widest" style={{ color: '#555' }}>👥 Друзья</p>
        <span className="text-xs px-2 py-0.5 rounded-full transition-colors group-hover:text-white"
          style={{ background: pending ? '#e5484d' : '#2a2a2a', color: pending ? '#fff' : '#777' }}>
          {pending ? `Заявки: ${pending}` : friends ? friends.length : '…'}
        </span>
      </div>
      {friends === null ? (
        <div className="flex flex-col gap-2 animate-pulse">
          {[0, 1, 2].map(i => <div key={i} className="h-7 rounded-lg" style={{ background: '#262626' }} />)}
        </div>
      ) : friends.length === 0 ? (
        <p className="text-xs leading-relaxed" style={{ color: '#555' }}>Друзей пока нет. Нажмите, чтобы найти друзей по имени.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {friends.slice(0, SHOW).map(f => {
            const online = isOnline(f)
            return (
              <div key={f.id} className="flex items-center gap-2.5">
                <Avatar profile={f} size={28} presence={online ? (f.presence === 'online' || f.presence === 'idle' || f.presence === 'dnd' ? f.presence : 'online') : 'offline'} ringColor="#1e1e1e" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white truncate">{displayName(f)}</p>
                  <p className="text-xs truncate" style={{ color: '#555' }}>
                    {f.custom_status ? `${f.custom_status_emoji} ${f.custom_status}` : online ? 'В сети' : lastSeenText(f.last_seen_at)}
                  </p>
                </div>
              </div>
            )
          })}
          {friends.length > SHOW && <p className="text-xs" style={{ color: '#555' }}>и ещё {friends.length - SHOW}</p>}
        </div>
      )}
    </Link>
  )
}
