'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { ProfileConfig, DEFAULT_CONFIG } from '@/lib/profile-config'
import { fetchProfileConfig, saveProfileConfig } from '@/lib/sync/remote'
import { PROFILE_KEY, resolveCacheOwner } from '@/lib/sync/userSync'

const STORAGE_KEY = PROFILE_KEY
const SAVE_DELAY_MS = 800

function readLocal(): Partial<ProfileConfig> | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved ? JSON.parse(saved) : null
  } catch {
    return null
  }
}

function writeLocal(config: ProfileConfig) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(config)) } catch {}
}

export function useProfileConfig() {
  const [config, setConfig] = useState<ProfileConfig>(DEFAULT_CONFIG)
  const [loaded, setLoaded] = useState(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<ProfileConfig | null>(null)

  useEffect(() => {
    let alive = true

    // 1) Мгновенно — из localStorage
    const local = readLocal()
    if (local) setConfig({ ...DEFAULT_CONFIG, ...local })
    setLoaded(true)

    // 2) Затем — из Supabase (для вошедшего пользователя)
    ;(async () => {
      const { userId, origin } = await resolveCacheOwner()
      if (!userId || !alive) return
      const remote = await fetchProfileConfig(userId).catch(() => null)
      if (!remote || !alive) return

      if (Object.keys(remote).length > 0) {
        const next = { ...DEFAULT_CONFIG, ...remote } as ProfileConfig
        setConfig(next)
        writeLocal(next)
      } else if (origin === 'guest' || origin === 'same') {
        // В базе пусто: переносим локальную настройку в аккаунт
        const current = readLocal()
        if (current) await saveProfileConfig({ ...DEFAULT_CONFIG, ...current }).catch(() => {})
      }
    })()

    return () => { alive = false }
  }, [])

  // Отложенное сохранение в базу, чтобы не слать запрос на каждый символ
  const flush = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = null
    const next = pending.current
    pending.current = null
    if (next) void saveProfileConfig(next).catch(() => {})
  }, [])

  useEffect(() => flush, [flush])

  const update = useCallback((patch: Partial<ProfileConfig>) => {
    setConfig(prev => {
      const next = { ...prev, ...patch }
      writeLocal(next)
      pending.current = next
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(flush, SAVE_DELAY_MS)
      return next
    })
  }, [flush])

  return { config, update, loaded }
}
