'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import AnimatedBg from '@/components/AnimatedBg'
import { createClient } from '@/lib/supabase/client'
import { authErrorMessage } from '@/lib/auth-errors'

// Сюда попадают по ссылке из письма «Забыли пароль?» (через /auth/callback, сессия уже есть)
export default function ResetPasswordPage() {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < 6) { setError('Пароль должен быть не менее 6 символов'); return }
    setLoading(true)
    setError('')
    const supabase = createClient()
    const { error } = await supabase.auth.updateUser({ password })
    setLoading(false)
    if (error) {
      setError(error.message.includes('session') ? 'Ссылка устарела. Запросите новую на странице входа.' : authErrorMessage(error))
      return
    }
    router.push('/catalog')
    router.refresh()
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center px-4" style={{ background: '#111' }}>
      <AnimatedBg />
      <div
        className="relative z-10 w-full max-w-md rounded-2xl p-8"
        style={{ background: 'rgba(25,25,25,0.85)', backdropFilter: 'blur(12px)', boxShadow: '0 8px 32px rgba(0,0,0,0.6)' }}
      >
        <h1 className="logo-gradient text-2xl font-bold mb-1" style={{ fontFamily: 'Rubik, sans-serif' }}>Aniori</h1>
        <p className="text-[#888] text-sm mb-8">Новый пароль</p>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <input
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="Минимум 6 символов"
            required
            className="input-aniori"
          />
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="btn-shimmer mt-2 py-3 rounded-lg text-white font-medium border-none cursor-pointer disabled:opacity-50"
          >
            {loading ? 'Сохраняем...' : 'Сохранить пароль'}
          </button>
        </form>
      </div>
    </div>
  )
}
