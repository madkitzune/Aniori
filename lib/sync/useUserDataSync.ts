'use client'

import { useEffect, useState } from 'react'
import { syncUserData } from './userSync'

/**
 * Возвращает счётчик, который увеличивается, когда история и закладки
 * подтянулись из Supabase. Добавьте его в зависимости эффекта, читающего localStorage.
 */
export function useUserDataSync(): number {
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let alive = true
    syncUserData().then(changed => { if (alive && changed) setVersion(v => v + 1) })
    return () => { alive = false }
  }, [])
  return version
}
