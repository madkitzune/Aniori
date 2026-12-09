'use client'

import { PRESENCE_META, displayName, type PublicProfile, type VisiblePresence } from '@/lib/social/types'

interface Props {
  profile: Pick<PublicProfile, 'username' | 'display_name' | 'avatar_url' | 'accent_color'> | null | undefined
  size?: number
  presence?: VisiblePresence | null
  /** Цвет фона под точкой статуса, чтобы получилась «вырезка» */
  ringColor?: string
  className?: string
}

export function StatusDot({ presence, size = 10, ringColor = '#1a1a1e' }: { presence: VisiblePresence; size?: number; ringColor?: string }) {
  const color = PRESENCE_META[presence].color
  const inner = Math.max(4, Math.round(size * 0.4))
  return (
    <span
      className="inline-flex items-center justify-center rounded-full"
      style={{ width: size, height: size, background: color, boxShadow: `0 0 0 ${Math.max(2, size * 0.25)}px ${ringColor}` }}
      title={PRESENCE_META[presence].label}
    >
      {presence === 'idle' && (
        <span className="rounded-full" style={{ width: inner, height: inner, background: ringColor, transform: `translate(-${size * 0.2}px, -${size * 0.2}px)` }} />
      )}
      {presence === 'dnd' && (
        <span className="rounded-full" style={{ width: size * 0.6, height: Math.max(2, size * 0.2), background: ringColor }} />
      )}
      {presence === 'offline' && (
        <span className="rounded-full" style={{ width: inner, height: inner, background: ringColor }} />
      )}
    </span>
  )
}

export default function Avatar({ profile, size = 32, presence, ringColor = '#1a1a1e', className = '' }: Props) {
  const name = displayName(profile ?? null)
  const accent = profile?.accent_color || '#8b8bf5'
  const dot = Math.max(10, Math.round(size * 0.32))

  return (
    <div className={`relative flex-shrink-0 ${className}`} style={{ width: size, height: size }}>
      {profile?.avatar_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={profile.avatar_url} alt="" className="w-full h-full rounded-full object-cover" draggable={false} />
      ) : (
        <div
          className="w-full h-full rounded-full flex items-center justify-center font-semibold text-white select-none"
          style={{ background: `linear-gradient(135deg, ${accent}, ${accent}66)`, fontSize: size * 0.42 }}
        >
          {name[0]?.toUpperCase() ?? '?'}
        </div>
      )}
      {presence && (
        <span className="absolute flex" style={{ right: -1, bottom: -1 }}>
          <StatusDot presence={presence} size={dot} ringColor={ringColor} />
        </span>
      )}
    </div>
  )
}
