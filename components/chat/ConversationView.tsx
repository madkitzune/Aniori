'use client'

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useChat } from './ChatProvider'
import Avatar from './Avatar'
import ProfileCard from './ProfileCard'
import UserPopout, { RelationActions, relationOf } from './UserPopout'
import { C } from './ChatShell'
import * as api from '@/lib/social/api'
import { displayName, LIMITS, PRESENCE_META, type Message } from '@/lib/social/types'

const GROUP_WINDOW_MS = 7 * 60 * 1000
const TYPING_SEND_EVERY_MS = 2500
const TYPING_SHOW_MS = 4000
const QUICK_EMOJI = ['😀', '😂', '🥹', '😍', '😎', '🤔', '😭', '😡', '👍', '🙏', '🔥', '💀', '🎉', '❤️', '✨', '👀', '🍿', '🌸']

/** Текущее время (вынесено, чтобы не считаться «нечистым» вызовом в рендере) */
const nowMs = () => Date.now()

function sameDay(a: string, b: string) {
  return new Date(a).toDateString() === new Date(b).toDateString()
}

function dayLabel(iso: string) {
  const d = new Date(iso)
  const today = new Date()
  const yesterday = new Date(); yesterday.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Сегодня'
  if (d.toDateString() === yesterday.toDateString()) return 'Вчера'
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
}

function timeLabel(iso: string, withDay = false) {
  const d = new Date(iso)
  const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  if (!withDay) return time
  const day = dayLabel(iso)
  return day === 'Сегодня' ? `Сегодня, ${time}` : day === 'Вчера' ? `Вчера, ${time}` : `${d.toLocaleDateString('ru-RU')} ${time}`
}

/** Текст сообщения со ссылками */
function RichText({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<]+)/g)
  return (
    <>
      {parts.map((part, i) =>
        /^https?:\/\//.test(part)
          ? <a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow" className="hover:underline" style={{ color: '#7aa2ff' }}>{part}</a>
          : <Fragment key={i}>{part}</Fragment>
      )}
    </>
  )
}

export default function ConversationView({ conversationId }: { conversationId: string }) {
  const {
    db, meId, profiles, presenceOf, ensureProfiles, friendships,
    setActiveConversation, markConversationRead, onMessage,
  } = useChat()

  const [otherId, setOtherId] = useState<string | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [loading, setLoading] = useState(true)
  const [hasMore, setHasMore] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [typing, setTyping] = useState(false)
  const [showPanel, setShowPanel] = useState(true)
  const [replyTo, setReplyTo] = useState<Message | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<Message | null>(null)
  const [pop, setPop] = useState<{ id: string; rect: DOMRect } | null>(null)

  const scroller = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)
  const prevHeight = useRef<number | null>(null)
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const typingChannel = useRef<ReturnType<typeof db.channel> | null>(null)

  const other = otherId ? profiles[otherId] : undefined
  const otherPresence = otherId ? presenceOf(otherId) : 'offline'
  const relation = otherId ? relationOf(friendships, meId, otherId).rel : 'none'

  // Загрузка участников и последних сообщений
  useEffect(() => {
    let alive = true
    setActiveConversation(conversationId)
    ;(async () => {
      try {
        const [members, msgs] = await Promise.all([
          api.fetchConversationMembers(db, conversationId),
          api.fetchMessages(db, conversationId),
        ])
        if (!alive) return
        if (!members.includes(meId)) { setError('Беседа не найдена или у вас нет к ней доступа.'); return }
        const o = members.find(id => id !== meId) ?? null
        setOtherId(o)
        await ensureProfiles(members)
        stickToBottom.current = true
        setMessages(msgs)
        setHasMore(msgs.length >= api.PAGE_SIZE)
        markConversationRead(conversationId)
      } catch (e) {
        if (alive) setError(api.humanError(e))
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
      setActiveConversation(null)
    }
  }, [db, conversationId, meId, ensureProfiles, setActiveConversation, markConversationRead])

  // Новые / изменённые / удалённые сообщения
  useEffect(() => onMessage(e => {
    if (e.type === 'delete') {
      setMessages(prev => prev.filter(m => m.id !== e.id))
      return
    }
    const m = e.message
    if (m.conversation_id !== conversationId) return
    if (e.type === 'update') {
      setMessages(prev => prev.map(x => (x.id === m.id ? { ...x, ...m } : x)))
      return
    }
    setMessages(prev => {
      if (prev.some(x => x.id === m.id)) return prev
      // Своё сообщение могло прийти раньше ответа сервера — заменяем черновик
      const tmp = prev.findIndex(x => x.pending && x.author_id === m.author_id && x.content === m.content)
      if (tmp !== -1) return prev.map((x, i) => (i === tmp ? m : x))
      return [...prev, m]
    })
    if (m.author_id !== meId) {
      setTyping(false)
      if (document.visibilityState === 'visible') markConversationRead(conversationId)
    }
  }), [onMessage, conversationId, meId, markConversationRead])

  // Отмечаем прочитанным, когда пользователь возвращается во вкладку
  useEffect(() => {
    const onVis = () => document.visibilityState === 'visible' && markConversationRead(conversationId)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [conversationId, markConversationRead])

  // «печатает…» через Realtime Broadcast
  useEffect(() => {
    const ch = db.channel(`typing:${conversationId}`, { config: { broadcast: { self: false } } })
    ch.on('broadcast', { event: 'typing' }, ({ payload }) => {
      if (payload?.user_id === meId) return
      setTyping(true)
      if (typingTimer.current) clearTimeout(typingTimer.current)
      typingTimer.current = setTimeout(() => setTyping(false), TYPING_SHOW_MS)
    }).subscribe()
    typingChannel.current = ch
    return () => {
      typingChannel.current = null
      if (typingTimer.current) clearTimeout(typingTimer.current)
      db.removeChannel(ch)
    }
  }, [db, conversationId, meId])

  const lastTypingSent = useRef(0)
  const notifyTyping = useCallback(() => {
    const now = Date.now()
    if (now - lastTypingSent.current < TYPING_SEND_EVERY_MS) return
    lastTypingSent.current = now
    typingChannel.current?.send({ type: 'broadcast', event: 'typing', payload: { user_id: meId } })
  }, [meId])

  // Прокрутка: вниз при новых сообщениях, сохранение позиции при подгрузке старых
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    if (prevHeight.current !== null) {
      el.scrollTop = el.scrollHeight - prevHeight.current
      prevHeight.current = null
    } else if (stickToBottom.current) {
      el.scrollTop = el.scrollHeight
    }
  }, [messages, typing])

  const loadOlder = async () => {
    if (loadingMore || !hasMore || !messages.length) return
    const first = messages.find(m => !m.pending)
    if (!first) return
    setLoadingMore(true)
    try {
      const older = await api.fetchMessages(db, conversationId, first.id)
      prevHeight.current = scroller.current?.scrollHeight ?? null
      setMessages(prev => [...older, ...prev])
      setHasMore(older.length >= api.PAGE_SIZE)
    } catch { /* попробуем при следующей прокрутке */ }
    finally { setLoadingMore(false) }
  }

  const onScroll = () => {
    const el = scroller.current
    if (!el) return
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    if (el.scrollTop < 200) loadOlder()
  }

  const send = async (text: string) => {
    const content = text.trim()
    if (!content) return
    const stamp = nowMs()
    const tempId = `t${stamp}`
    const draft: Message = {
      id: -stamp, tempId, conversation_id: conversationId, author_id: meId, content,
      reply_to_id: replyTo?.id ?? null, created_at: new Date(stamp).toISOString(), edited_at: null, pending: true,
    }
    stickToBottom.current = true
    setMessages(prev => [...prev, draft])
    setReplyTo(null)
    lastTypingSent.current = 0
    try {
      const saved = await api.sendMessage(db, conversationId, meId, content, draft.reply_to_id)
      setMessages(prev => {
        if (prev.some(x => x.id === saved.id)) return prev.filter(x => x.tempId !== tempId)
        return prev.map(x => (x.tempId === tempId ? saved : x))
      })
    } catch {
      setMessages(prev => prev.map(x => (x.tempId === tempId ? { ...x, pending: false, failed: true } : x)))
    }
  }

  const retry = (m: Message) => {
    setMessages(prev => prev.filter(x => x.tempId !== m.tempId))
    send(m.content)
  }

  const saveEdit = async (m: Message, content: string) => {
    const text = content.trim()
    setEditingId(null)
    if (!text) { setConfirmDelete(m); return }
    if (text === m.content) return
    setMessages(prev => prev.map(x => (x.id === m.id ? { ...x, content: text, edited_at: new Date().toISOString() } : x)))
    try { await api.editMessage(db, m.id, text) } catch {
      setMessages(prev => prev.map(x => (x.id === m.id ? m : x)))
    }
  }

  const doDelete = async (m: Message) => {
    setConfirmDelete(null)
    setMessages(prev => prev.filter(x => x.id !== m.id))
    try { await api.deleteMessage(db, m.id) } catch {
      setMessages(prev => [...prev, m].sort((a, b) => a.id - b.id))
    }
  }

  const byId = useMemo(() => new Map(messages.map(m => [m.id, m])), [messages])

  if (error) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div>
          <p className="text-4xl mb-3">🔒</p>
          <p className="text-white font-semibold mb-1">Не удалось открыть беседу</p>
          <p className="text-sm mb-4" style={{ color: C.muted }}>{error}</p>
          <Link href="/chat" className="text-sm" style={{ color: '#7aa2ff' }}>← К друзьям</Link>
        </div>
      </div>
    )
  }

  const blocked = relation === 'blocked'

  return (
    <div className="flex-1 flex min-h-0">
      <div className="flex-1 flex flex-col min-w-0">
        {/* Шапка */}
        <header className="h-12 px-4 flex items-center gap-3 flex-shrink-0" style={{ borderBottom: `1px solid ${C.rail}` }}>
          <Link href="/chat" className="md:hidden text-xl" style={{ color: C.muted }}>←</Link>
          <span className="text-xl" style={{ color: C.muted }}>@</span>
          <button className="flex items-center gap-2 min-w-0"
            onClick={e => otherId && setPop({ id: otherId, rect: e.currentTarget.getBoundingClientRect() })}>
            <Avatar profile={other} size={24} presence={otherPresence} ringColor={C.main} />
            <span className="text-white font-semibold truncate">{displayName(other)}</span>
          </button>
          {other?.custom_status && (
            <span className="hidden sm:block text-sm truncate" style={{ color: C.muted }}>
              {other.custom_status_emoji} {other.custom_status}
            </span>
          )}
          <div className="flex-1" />
          <button onClick={() => setShowPanel(v => !v)} title={showPanel ? 'Скрыть профиль' : 'Показать профиль'}
            className="hidden lg:flex w-8 h-8 items-center justify-center rounded hover:text-white"
            style={{ color: showPanel ? '#fff' : C.muted }}>
            <i className="ti ti-user-circle text-[22px]" />
          </button>
        </header>

        {/* Лента сообщений */}
        <div ref={scroller} onScroll={onScroll} className="flex-1 overflow-y-auto chat-scroll">
          {loading ? <MessagesSkeleton /> : (
            <div className="pb-4 pt-6 flex flex-col">
              {!hasMore && other && (
                <div className="px-4 mb-6">
                  <Avatar profile={other} size={80} />
                  <p className="text-3xl font-bold text-white mt-3">{displayName(other)}</p>
                  <p className="text-xl text-white/80 mb-1">{other.username}</p>
                  <p className="text-[15px]" style={{ color: C.muted }}>
                    Это начало вашей переписки с <b className="text-white/90">{displayName(other)}</b>.
                  </p>
                </div>
              )}
              {loadingMore && <p className="text-center text-xs py-2" style={{ color: C.muted }}>Загружаем ранние сообщения…</p>}

              {messages.map((m, i) => {
                const prev = messages[i - 1]
                const newDay = !prev || !sameDay(prev.created_at, m.created_at)
                const grouped = !!prev && !newDay && prev.author_id === m.author_id && !m.reply_to_id
                  && new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < GROUP_WINDOW_MS
                return (
                  <Fragment key={m.tempId ?? m.id}>
                    {newDay && (
                      <div className="flex items-center gap-2 px-4 my-3">
                        <div className="flex-1 h-px" style={{ background: C.line }} />
                        <span className="text-xs font-semibold" style={{ color: C.muted }}>{dayLabel(m.created_at)}</span>
                        <div className="flex-1 h-px" style={{ background: C.line }} />
                      </div>
                    )}
                    <MessageRow
                      m={m}
                      grouped={grouped}
                      own={m.author_id === meId}
                      replied={m.reply_to_id ? byId.get(m.reply_to_id) : undefined}
                      editing={editingId === m.id}
                      onReply={() => setReplyTo(m)}
                      onEdit={() => setEditingId(m.id)}
                      onCancelEdit={() => setEditingId(null)}
                      onSaveEdit={text => saveEdit(m, text)}
                      onDelete={() => setConfirmDelete(m)}
                      onRetry={() => retry(m)}
                      onAuthor={(rect) => setPop({ id: m.author_id, rect })}
                    />
                  </Fragment>
                )
              })}
            </div>
          )}
        </div>

        {/* Поле ввода */}
        <div className="px-4 pb-1 flex-shrink-0">
          {blocked ? (
            <div className="rounded-lg px-4 py-3 text-sm text-center" style={{ background: C.side, color: C.muted }}>
              Вы заблокировали этого пользователя. Разблокируйте его, чтобы написать.
            </div>
          ) : (
            <Composer
              key={conversationId}
              placeholder={`Написать ${displayName(other)}`}
              replyTo={replyTo}
              replyName={replyTo ? displayName(profiles[replyTo.author_id]) : ''}
              onCancelReply={() => setReplyTo(null)}
              onSend={send}
              onTyping={notifyTyping}
              onEditLast={() => {
                const last = [...messages].reverse().find(x => x.author_id === meId && !x.pending && !x.failed)
                if (last) setEditingId(last.id)
              }}
            />
          )}
          <div className="h-6 flex items-center text-xs" style={{ color: C.muted }}>
            {typing && other && (
              <span className="flex items-center gap-1.5">
                <TypingDots /> <b className="text-white/90">{displayName(other)}</b> печатает…
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Профиль собеседника справа */}
      {showPanel && other && (
        <aside className="hidden lg:block w-[340px] flex-shrink-0" style={{ background: C.side }}>
          <ProfileCard
            profile={other}
            presence={otherPresence}
            fill
            actions={relation !== 'friend' ? <RelationActions userId={other.id} compact /> : undefined}
            note={relation === 'friend' ? (
              <p className="text-xs" style={{ color: C.muted }}>Вы друзья · {PRESENCE_META[otherPresence].label.toLowerCase()}</p>
            ) : null}
          />
        </aside>
      )}

      {pop && <UserPopout userId={pop.id} anchor={pop.rect} onClose={() => setPop(null)} />}

      {confirmDelete && (
        <div className="fixed inset-0 z-[1200] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.7)' }} onMouseDown={() => setConfirmDelete(null)}>
          <div className="w-full max-w-md rounded-xl overflow-hidden chat-pop" style={{ background: C.main }} onMouseDown={e => e.stopPropagation()}>
            <div className="p-4">
              <p className="text-white text-lg font-semibold mb-1">Удалить сообщение</p>
              <p className="text-sm mb-3" style={{ color: C.muted }}>Точно удалить это сообщение? Отменить будет нельзя.</p>
              <div className="rounded-md p-3 text-sm text-white/90 whitespace-pre-wrap break-words max-h-40 overflow-y-auto" style={{ background: C.side }}>
                {confirmDelete.content}
              </div>
            </div>
            <div className="flex justify-end gap-2 px-4 py-3" style={{ background: C.side }}>
              <button onClick={() => setConfirmDelete(null)} className="text-sm px-4 py-2 rounded text-white hover:underline">Отмена</button>
              <button autoFocus onClick={() => doDelete(confirmDelete)} className="text-sm px-4 py-2 rounded text-white" style={{ background: '#c4373c' }}>Удалить</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function MessageRow({ m, grouped, own, replied, editing, onReply, onEdit, onCancelEdit, onSaveEdit, onDelete, onRetry, onAuthor }: {
  m: Message
  grouped: boolean
  own: boolean
  replied?: Message
  editing: boolean
  onReply: () => void
  onEdit: () => void
  onCancelEdit: () => void
  onSaveEdit: (text: string) => void
  onDelete: () => void
  onRetry: () => void
  onAuthor: (rect: DOMRect) => void
}) {
  const { profiles } = useChat()
  const author = profiles[m.author_id]
  const repliedAuthor = replied ? profiles[replied.author_id] : undefined
  const [draft, setDraft] = useState(m.content)

  return (
    <div className={`group relative flex gap-4 px-4 hover:bg-black/15 ${grouped ? 'py-0.5' : 'pt-1 pb-0.5 mt-3'}`}>
      {/* Колонка аватара */}
      <div className="w-10 flex-shrink-0">
        {grouped ? (
          <span className="hidden group-hover:block text-[10px] text-right pt-1" style={{ color: C.muted }}>{timeLabel(m.created_at)}</span>
        ) : (
          <button onClick={e => onAuthor(e.currentTarget.getBoundingClientRect())} className={m.reply_to_id ? 'mt-5' : 'mt-0.5'}>
            <Avatar profile={author} size={40} />
          </button>
        )}
      </div>

      <div className="min-w-0 flex-1">
        {m.reply_to_id && (
          <p className="text-[13px] truncate mb-0.5 flex items-center gap-1.5" style={{ color: C.muted }}>
            <span style={{ color: '#5a5a63' }}>╭</span>
            {replied ? <>
              <span className="font-semibold" style={{ color: repliedAuthor?.accent_color || '#ccc' }}>{displayName(repliedAuthor)}</span>
              <span className="truncate">{replied.content}</span>
            </> : <i>Исходное сообщение не загружено</i>}
          </p>
        )}
        {!grouped && (
          <p className="flex items-baseline gap-2">
            <button onClick={e => onAuthor(e.currentTarget.getBoundingClientRect())}
              className="font-semibold text-[15px] hover:underline" style={{ color: author?.accent_color || '#fff' }}>
              {displayName(author)}
            </button>
            <span className="text-xs" style={{ color: C.muted }}>{timeLabel(m.created_at, true)}</span>
          </p>
        )}

        {editing ? (
          <div className="mt-1">
            <AutoTextarea
              value={draft}
              onChange={setDraft}
              autoFocus
              onKeyDown={e => {
                if (e.key === 'Escape') onCancelEdit()
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSaveEdit(draft) }
              }}
              className="w-full rounded-lg px-3 py-2 text-[15px] text-white outline-none resize-none"
              style={{ background: C.side }}
            />
            <p className="text-xs mt-1" style={{ color: C.muted }}>
              Esc — <button className="hover:underline" style={{ color: '#7aa2ff' }} onClick={onCancelEdit}>отмена</button>
              {' · '}Enter — <button className="hover:underline" style={{ color: '#7aa2ff' }} onClick={() => onSaveEdit(draft)}>сохранить</button>
            </p>
          </div>
        ) : (
          <p className="text-[15px] leading-[1.4] whitespace-pre-wrap break-words"
            style={{ color: m.failed ? '#f87171' : m.pending ? '#8d8d98' : '#dcdce2' }}>
            <RichText text={m.content} />
            {m.edited_at && <span className="text-[11px] ml-1" style={{ color: C.muted }} title={timeLabel(m.edited_at, true)}>(изменено)</span>}
          </p>
        )}
        {m.failed && (
          <p className="text-xs mt-0.5" style={{ color: '#f87171' }}>
            Не отправлено. <button className="underline" onClick={onRetry}>Повторить</button>
          </p>
        )}
      </div>

      {/* Панель действий при наведении */}
      {!editing && !m.pending && !m.failed && (
        <div className="absolute right-4 -top-4 hidden group-hover:flex rounded-md overflow-hidden shadow-lg" style={{ background: C.side, border: `1px solid ${C.line}` }}>
          <ToolBtn icon="ti-arrow-back-up" title="Ответить" onClick={onReply} />
          {own && <ToolBtn icon="ti-pencil" title="Изменить" onClick={onEdit} />}
          {own && <ToolBtn icon="ti-trash" title="Удалить" danger onClick={onDelete} />}
        </div>
      )}
    </div>
  )
}

function ToolBtn({ icon, title, onClick, danger }: { icon: string; title: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} title={title}
      className={`w-8 h-8 flex items-center justify-center hover:bg-white/5 ${danger ? 'hover:text-[#f87171]' : 'hover:text-white'}`}
      style={{ color: C.muted }}>
      <i className={`ti ${icon} text-[18px]`} />
    </button>
  )
}

function AutoTextarea({ value, onChange, className, style, inputRef, ...rest }: {
  value: string
  onChange: (v: string) => void
  className?: string
  style?: React.CSSProperties
  inputRef?: React.RefObject<HTMLTextAreaElement>
} & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>) {
  const localRef = useRef<HTMLTextAreaElement>(null)
  const ref = inputRef ?? localRef
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 240) + 'px'
  }, [value, ref])
  return (
    <textarea ref={ref} rows={1} value={value} onChange={e => onChange(e.target.value)}
      className={className} style={style} {...rest} />
  )
}

function Composer({ placeholder, replyTo, replyName, onCancelReply, onSend, onTyping, onEditLast }: {
  placeholder: string
  replyTo: Message | null
  replyName: string
  onCancelReply: () => void
  onSend: (text: string) => void
  onTyping: () => void
  onEditLast: () => void
}) {
  const [text, setText] = useState('')
  const [emoji, setEmoji] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  const over = text.length > LIMITS.message

  useEffect(() => { if (replyTo) ref.current?.focus() }, [replyTo])

  const submit = () => {
    if (!text.trim() || over) return
    onSend(text)
    setText('')
  }

  return (
    <div className="relative">
      {replyTo && (
        <div className="flex items-center justify-between px-4 py-2 rounded-t-lg text-sm" style={{ background: C.side, color: C.muted }}>
          <span className="truncate">Ответ <b className="text-white/90">{replyName}</b></span>
          <button onClick={onCancelReply} className="hover:text-white" title="Отменить ответ">✕</button>
        </div>
      )}
      <div className={`flex items-end gap-2 px-3 ${replyTo ? 'rounded-b-lg' : 'rounded-lg'}`} style={{ background: '#26262c' }}>
        <AutoTextarea
          inputRef={ref}
          value={text}
          onChange={v => { setText(v); if (v) onTyping() }}
          placeholder={placeholder}
          maxLength={LIMITS.message + 200}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit() }
            if (e.key === 'ArrowUp' && !text) { e.preventDefault(); onEditLast() }
            if (e.key === 'Escape' && replyTo) onCancelReply()
          }}
          className="flex-1 bg-transparent outline-none resize-none text-[15px] py-3 text-white placeholder:text-[#6d6d78]"
          autoFocus
        />
        <div className="flex items-center gap-1 py-2">
          {text.length > LIMITS.message - 200 && (
            <span className="text-xs mr-1" style={{ color: over ? '#f87171' : C.muted }}>{LIMITS.message - text.length}</span>
          )}
          <button onClick={() => setEmoji(v => !v)} title="Эмодзи" className="w-8 h-8 flex items-center justify-center text-xl grayscale hover:grayscale-0 transition">😊</button>
          <button onClick={submit} disabled={!text.trim() || over} title="Отправить"
            className="w-8 h-8 flex items-center justify-center rounded disabled:opacity-30" style={{ color: '#fff' }}>
            <i className="ti ti-send text-[20px]" />
          </button>
        </div>
      </div>
      {emoji && (
        <>
          <div className="fixed inset-0 z-[1100]" onMouseDown={() => setEmoji(false)} />
          <div className="absolute right-0 bottom-full mb-2 z-[1101] grid grid-cols-6 gap-1 p-2 rounded-lg shadow-2xl chat-pop" style={{ background: '#0f0f12', border: `1px solid ${C.line}` }}>
            {QUICK_EMOJI.map(e => (
              <button key={e} className="w-9 h-9 text-xl rounded hover:bg-white/10"
                onClick={() => { setText(t => t + e); setEmoji(false); ref.current?.focus() }}>
                {e}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function TypingDots() {
  return (
    <span className="inline-flex gap-[3px]">
      {[0, 1, 2].map(i => (
        <span key={i} className="w-1.5 h-1.5 rounded-full bg-white/80 chat-typing" style={{ animationDelay: `${i * 0.15}s` }} />
      ))}
    </span>
  )
}

function MessagesSkeleton() {
  return (
    <div className="px-4 pt-8 flex flex-col gap-6">
      {[60, 40, 75, 30, 55].map((w, i) => (
        <div key={i} className="flex gap-4 animate-pulse">
          <div className="w-10 h-10 rounded-full" style={{ background: C.hover }} />
          <div className="flex-1">
            <div className="h-3 w-24 rounded mb-2" style={{ background: C.hover }} />
            <div className="h-3 rounded" style={{ background: C.hover, width: `${w}%` }} />
          </div>
        </div>
      ))}
    </div>
  )
}
