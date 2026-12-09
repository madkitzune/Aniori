'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Avatar from './Avatar'
import { displayName, PRESENCE_META, type PublicProfile, type VisiblePresence } from '@/lib/social/types'

interface CardProps {
  profile: PublicProfile
  presence: VisiblePresence
  width?: number
  /** Кнопки под шапкой: «Написать», «Добавить в друзья»… */
  actions?: React.ReactNode
  /** Растянуть по высоте (боковая панель в переписке) */
  fill?: boolean
  note?: React.ReactNode
}

export function formatJoined(iso: string) {
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
}

export function lastSeenText(iso: string) {
  const diff = Date.now() - new Date(iso).getTime()
  const min = Math.round(diff / 60000)
  if (min < 2) return 'был(а) только что'
  if (min < 60) return `был(а) ${min} мин. назад`
  const h = Math.round(min / 60)
  if (h < 24) return `был(а) ${h} ч. назад`
  const d = Math.round(h / 24)
  if (d === 1) return 'был(а) вчера'
  if (d < 30) return `был(а) ${d} дн. назад`
  return `был(а) ${new Date(iso).toLocaleDateString('ru-RU')}`
}

export default function ProfileCard({ profile, presence, width = 300, actions, fill, note }: CardProps) {
  const accent = profile.accent_color || '#8b8bf5'
  const bannerH = fill ? 120 : 105
  const avatar = 80

  return (
    <div
      className={`overflow-hidden flex flex-col ${fill ? 'h-full' : 'rounded-xl shadow-2xl'}`}
      style={{
        width: fill ? '100%' : width,
        background: `linear-gradient(180deg, ${accent}26 0%, #18181c 45%)`,
        border: fill ? 'none' : `1px solid ${accent}55`,
      }}
    >
      <div
        className="flex-shrink-0"
        style={{
          height: bannerH,
          background: profile.banner_url ? `url(${JSON.stringify(profile.banner_url)}) center/cover` : profile.banner_color,
        }}
      />
      <div className="relative px-4" style={{ marginTop: -avatar / 2 }}>
        <div className="rounded-full inline-block" style={{ padding: 5, background: '#18181c' }}>
          <Avatar profile={profile} size={avatar} presence={presence} ringColor="#18181c" />
        </div>
      </div>

      <div className={`px-4 pb-4 pt-2 flex flex-col gap-3 ${fill ? 'flex-1 overflow-y-auto' : ''}`}>
        <div>
          <p className="text-white text-xl font-semibold leading-tight break-words">{displayName(profile)}</p>
          <p className="text-sm" style={{ color: '#b5b5be' }}>
            {profile.username}
            {profile.pronouns && <span style={{ color: '#7d7d88' }}> · {profile.pronouns}</span>}
          </p>
          {(profile.custom_status || profile.custom_status_emoji) && (
            <p className="text-sm mt-2 flex items-center gap-1.5" style={{ color: '#d6d6dd' }}>
              {profile.custom_status_emoji && <span>{profile.custom_status_emoji}</span>}
              <span className="break-words">{profile.custom_status}</span>
            </p>
          )}
        </div>

        {actions && <div className="flex gap-2 flex-wrap">{actions}</div>}

        <div className="rounded-lg p-3 flex flex-col gap-3" style={{ background: '#111114cc' }}>
          {profile.about_me && (
            <Section title="Обо мне">
              <p className="text-sm whitespace-pre-wrap break-words" style={{ color: '#dcdce2' }}>{profile.about_me}</p>
            </Section>
          )}
          <Section title="В Aniori с">
            <p className="text-sm" style={{ color: '#dcdce2' }}>{formatJoined(profile.created_at)}</p>
          </Section>
          <Section title="Статус">
            <p className="text-sm" style={{ color: '#dcdce2' }}>
              {PRESENCE_META[presence].label}
              {presence === 'offline' && <span style={{ color: '#7d7d88' }}> · {lastSeenText(profile.last_seen_at)}</span>}
            </p>
          </Section>
          {note}
        </div>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-wide mb-1" style={{ color: '#a0a0aa' }}>{title}</p>
      {children}
    </div>
  )
}

/** Всплывающая карточка рядом с элементом, по которому кликнули */
export function Popout({ anchor, onClose, children }: { anchor: DOMRect; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const w = el.offsetWidth
    const h = el.offsetHeight
    let left = anchor.right + 12
    if (left + w > window.innerWidth - 8) left = Math.max(8, anchor.left - w - 12)
    let top = anchor.top
    if (top + h > window.innerHeight - 8) top = Math.max(80, window.innerHeight - h - 8)
    setPos({ left, top })
  }, [anchor])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <>
      <div className="fixed inset-0 z-[1100]" onMouseDown={onClose} />
      <div
        ref={ref}
        className="fixed z-[1101] chat-pop"
        style={{ left: pos?.left ?? -9999, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden' }}
      >
        {children}
      </div>
    </>
  )
}
