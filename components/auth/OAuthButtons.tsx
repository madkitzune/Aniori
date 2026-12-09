'use client'

import { useState } from 'react'
import type { Provider } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { authErrorMessage } from '@/lib/auth-errors'

const PROVIDERS: { id: Provider; label: string; icon: string; bg: string; color: string }[] = [
  { id: 'google',  label: 'Google',  icon: 'ti-brand-google-filled', bg: '#fff',    color: '#111' },
  { id: 'discord', label: 'Discord', icon: 'ti-brand-discord-filled', bg: '#5865F2', color: '#fff' },
]

// Вход через Google и Discord (провайдеры включаются в Supabase → Authentication → Providers)
export default function OAuthButtons() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<Provider | null>(null)

  const signIn = async (provider: Provider) => {
    setError('')
    setBusy(provider)
    const { error } = await createClient().auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    })
    // При успехе браузер уходит на страницу провайдера, сюда возвращаемся только с ошибкой
    if (error) {
      setError(error.message.includes('provider is not enabled')
        ? `Вход через ${provider === 'google' ? 'Google' : 'Discord'} ещё не включён в настройках Supabase`
        : authErrorMessage(error))
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3 text-xs text-[#555]">
        <span className="flex-1 h-px bg-[#2a2a2a]" /> или <span className="flex-1 h-px bg-[#2a2a2a]" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {PROVIDERS.map(p => (
          <button
            key={p.id}
            type="button"
            onClick={() => signIn(p.id)}
            disabled={busy !== null}
            className="py-2.5 rounded-lg text-sm font-medium border-none cursor-pointer flex items-center justify-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-50"
            style={{ background: p.bg, color: p.color }}
          >
            <i className={`ti ${p.icon}`} style={{ fontSize: 16 }} aria-hidden="true" />
            {busy === p.id ? 'Переходим…' : p.label}
          </button>
        ))}
      </div>
      {error && <p className="text-red-400 text-sm">{error}</p>}
    </div>
  )
}
