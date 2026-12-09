'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import * as api from '@/lib/social/api'
import type {
  ConversationSummary, Friendship, Message, Presence, ProfileEdit, PublicProfile, VisiblePresence,
} from '@/lib/social/types'

type MessageEvent =
  | { type: 'insert'; message: Message }
  | { type: 'update'; message: Message }
  | { type: 'delete'; id: number }

export interface ChatState {
  db: SupabaseClient
  meId: string
  me: PublicProfile | null
  profiles: Record<string, PublicProfile>
  friendships: Friendship[]
  conversations: ConversationSummary[]
  ready: boolean
  setupError: string | null
  /** Статус пользователя с учётом того, в сети ли он сейчас */
  presenceOf: (userId: string) => VisiblePresence
  ensureProfiles: (ids: string[]) => Promise<void>
  refreshFriendships: () => Promise<void>
  refreshConversations: () => Promise<void>
  updateProfile: (patch: Partial<ProfileEdit>) => Promise<void>
  setPresence: (p: Presence) => Promise<void>
  setActiveConversation: (id: string | null) => void
  markConversationRead: (id: string) => void
  onMessage: (cb: (e: MessageEvent) => void) => () => void
  settingsOpen: boolean
  openSettings: (section?: SettingsSection) => void
  closeSettings: () => void
  settingsSection: SettingsSection
}

export type SettingsSection = 'account' | 'profile' | 'status'

export const ChatContext = createContext<ChatState | null>(null)
const Ctx = ChatContext

export function useChat() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useChat must be used inside ChatProvider')
  return v
}

const IDLE_AFTER_MS = 5 * 60 * 1000
const LAST_SEEN_EVERY_MS = 2 * 60 * 1000

export default function ChatProvider({ meId, children }: { meId: string; children: React.ReactNode }) {
  const db = useMemo(() => createClient(), [])
  const [me, setMe] = useState<PublicProfile | null>(null)
  const [profiles, setProfiles] = useState<Record<string, PublicProfile>>({})
  const [friendships, setFriendships] = useState<Friendship[]>([])
  const [conversations, setConversations] = useState<ConversationSummary[]>([])
  const [online, setOnline] = useState<Record<string, VisiblePresence>>({})
  const [ready, setReady] = useState(false)
  const [setupError, setSetupError] = useState<string | null>(null)
  const [autoIdle, setAutoIdle] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('profile')

  const profilesRef = useRef(profiles)
  useEffect(() => { profilesRef.current = profiles }, [profiles])
  const activeConv = useRef<string | null>(null)
  const listeners = useRef(new Set<(e: MessageEvent) => void>())
  const presenceChannel = useRef<RealtimeChannel | null>(null)

  const ensureProfiles = useCallback(async (ids: string[]) => {
    const missing = [...new Set(ids)].filter(id => id && !profilesRef.current[id])
    if (!missing.length) return
    try {
      const rows = await api.fetchProfiles(db, missing)
      setProfiles(prev => {
        const next = { ...prev }
        for (const r of rows) next[r.id] = r
        return next
      })
    } catch { /* профиль подтянется при следующем обновлении */ }
  }, [db])

  const refreshFriendships = useCallback(async () => {
    const rows = await api.fetchFriendships(db)
    setFriendships(rows)
    await ensureProfiles(rows.flatMap(r => [r.requester_id, r.addressee_id]))
  }, [db, ensureProfiles])

  const refreshConversations = useCallback(async () => {
    const rows = await api.fetchConversations(db)
    setConversations(rows.map(r => r.conversation_id === activeConv.current ? { ...r, unread_count: 0 } : r))
    await ensureProfiles(rows.map(r => r.other_id))
  }, [db, ensureProfiles])

  const refreshMe = useCallback(async () => {
    const [row] = await api.fetchProfiles(db, [meId])
    if (row) {
      setMe(row)
      setProfiles(prev => ({ ...prev, [row.id]: row }))
    }
    return row
  }, [db, meId])

  // Первая загрузка
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        await Promise.all([refreshMe(), refreshFriendships(), refreshConversations()])
        api.touchLastSeen(db)
      } catch (e) {
        if (alive) setSetupError(api.humanError(e))
      } finally {
        if (alive) setReady(true)
      }
    })()
    return () => { alive = false }
  }, [db, refreshMe, refreshFriendships, refreshConversations])

  // Realtime: друзья и сообщения
  useEffect(() => {
    const channel = db
      .channel(`social:${meId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => {
        refreshFriendships().catch(() => {})
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, payload => {
        const m = payload.new as Message
        listeners.current.forEach(cb => cb({ type: 'insert', message: m }))
        setConversations(prev => {
          const idx = prev.findIndex(c => c.conversation_id === m.conversation_id)
          if (idx === -1) {
            refreshConversations().catch(() => {})
            return prev
          }
          const c = prev[idx]
          const isActive = activeConv.current === m.conversation_id
          const updated: ConversationSummary = {
            ...c,
            last_message: m.content,
            last_author_id: m.author_id,
            last_message_at: m.created_at,
            unread_count: m.author_id === meId || isActive ? 0 : c.unread_count + 1,
          }
          return [updated, ...prev.slice(0, idx), ...prev.slice(idx + 1)]
        })
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, payload => {
        listeners.current.forEach(cb => cb({ type: 'update', message: payload.new as Message }))
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, payload => {
        const id = (payload.old as { id?: number }).id
        if (id) listeners.current.forEach(cb => cb({ type: 'delete', id }))
      })
      .subscribe()
    return () => { db.removeChannel(channel) }
  }, [db, meId, refreshFriendships, refreshConversations])

  // Онлайн-статус через Realtime Presence. Невидимка в канал не попадает.
  const chosenPresence: Presence = me?.presence === 'offline' || !me ? 'online' : me.presence
  const effectivePresence: Presence = chosenPresence === 'online' && autoIdle ? 'idle' : chosenPresence

  useEffect(() => {
    const channel = db.channel('aniori:online', { config: { presence: { key: meId } } })
    presenceChannel.current = channel
    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<{ presence: VisiblePresence }>()
        const next: Record<string, VisiblePresence> = {}
        for (const [userId, metas] of Object.entries(state)) {
          const last = metas[metas.length - 1]
          if (last) next[userId] = last.presence
        }
        setOnline(next)
      })
      .subscribe()
    return () => {
      presenceChannel.current = null
      db.removeChannel(channel)
    }
  }, [db, meId])

  useEffect(() => {
    const channel = presenceChannel.current
    if (!channel || !ready) return
    const apply = () => {
      if (effectivePresence === 'invisible') channel.untrack()
      else channel.track({ presence: effectivePresence })
    }
    // Канал может быть ещё не подключён: повторяем, пока не получится
    apply()
    const t = setTimeout(apply, 1500)
    return () => clearTimeout(t)
  }, [effectivePresence, ready])

  // «Неактивен» сам ставится, если вкладка скрыта дольше 5 минут
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const onVis = () => {
      if (timer) clearTimeout(timer)
      if (document.visibilityState === 'hidden') {
        timer = setTimeout(() => setAutoIdle(true), IDLE_AFTER_MS)
      } else {
        setAutoIdle(false)
        api.touchLastSeen(db)
      }
    }
    document.addEventListener('visibilitychange', onVis)
    const beat = setInterval(() => api.touchLastSeen(db), LAST_SEEN_EVERY_MS)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      if (timer) clearTimeout(timer)
      clearInterval(beat)
    }
  }, [db])

  // Счётчик непрочитанных во вкладке браузера
  const unreadTotal = conversations.reduce((n, c) => n + c.unread_count, 0)
  const pendingIncoming = friendships.filter(f => f.status === 'pending' && f.addressee_id === meId).length
  useEffect(() => {
    const base = 'Сообщения — Aniori'
    const n = unreadTotal + pendingIncoming
    document.title = n > 0 ? `(${n}) ${base}` : base
  }, [unreadTotal, pendingIncoming])

  const presenceOf = useCallback((userId: string): VisiblePresence => {
    if (userId === meId) return effectivePresence === 'invisible' ? 'offline' : effectivePresence
    return online[userId] ?? 'offline'
  }, [online, meId, effectivePresence])

  const updateProfile = useCallback(async (patch: Partial<ProfileEdit>) => {
    await api.updateMyProfile(db, meId, patch)
    setMe(prev => prev ? { ...prev, ...patch } : prev)
    setProfiles(prev => prev[meId] ? { ...prev, [meId]: { ...prev[meId], ...patch } } : prev)
  }, [db, meId])

  const setPresence = useCallback(async (p: Presence) => {
    setMe(prev => prev ? { ...prev, presence: p } : prev)
    await api.updateMyProfile(db, meId, { presence: p })
  }, [db, meId])

  const setActiveConversation = useCallback((id: string | null) => {
    activeConv.current = id
  }, [])

  const markConversationRead = useCallback((id: string) => {
    setConversations(prev => prev.map(c => c.conversation_id === id && c.unread_count ? { ...c, unread_count: 0 } : c))
    api.markRead(db, id)
  }, [db])

  const onMessage = useCallback((cb: (e: MessageEvent) => void) => {
    listeners.current.add(cb)
    return () => { listeners.current.delete(cb) }
  }, [])

  const value: ChatState = {
    db, meId, me, profiles, friendships, conversations, ready, setupError,
    presenceOf, ensureProfiles, refreshFriendships, refreshConversations,
    updateProfile, setPresence, setActiveConversation, markConversationRead,
    onMessage,
    settingsOpen, settingsSection,
    openSettings: (section = 'profile') => { setSettingsSection(section); setSettingsOpen(true) },
    closeSettings: () => setSettingsOpen(false),
  }

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
