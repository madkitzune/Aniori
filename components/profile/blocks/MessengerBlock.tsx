'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { fetchConversations } from '@/lib/social/api'

export default function MessengerBlock() {
  const [unread, setUnread] = useState<number | null>(null)

  useEffect(() => {
    let alive = true
    fetchConversations(createClient())
      .then(rows => { if (alive) setUnread(rows.reduce((n, r) => n + r.unread_count, 0)) })
      .catch(() => { if (alive) setUnread(0) })
    return () => { alive = false }
  }, [])

  return (
    <Link
      href="/chat"
      className="rounded-2xl h-full flex flex-col items-center justify-center gap-3 p-4 cursor-pointer group"
      style={{ background: '#1e1e1e', minHeight: 120, border: '1px solid #2a2a2a' }}
    >
      <div
        className="relative w-12 h-12 rounded-full flex items-center justify-center text-2xl transition-transform group-hover:scale-110"
        style={{ background: 'linear-gradient(135deg, #3a3a3a, #252525)' }}
      >
        💬
        {!!unread && (
          <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full text-[11px] font-bold text-white flex items-center justify-center"
            style={{ background: '#e5484d', boxShadow: '0 0 0 3px #1e1e1e' }}>
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </div>
      <div className="text-center">
        <p className="text-white font-semibold text-sm">Мессенджер</p>
        <p className="text-xs mt-0.5" style={{ color: '#666' }}>
          {unread ? `Непрочитанных: ${unread}` : 'Личные сообщения и друзья'}
        </p>
      </div>
    </Link>
  )
}
