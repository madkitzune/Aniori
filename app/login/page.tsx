'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import AnimatedBg from '@/components/AnimatedBg'
import { authErrorMessage } from '@/lib/auth-errors'
import OAuthButtons from '@/components/auth/OAuthButtons'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState('')
  const router = useRouter()

  // Ошибка или сообщение после перехода по ссылке из письма (/auth/callback)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('error') === 'link') setError('Ссылка из письма недействительна или устарела. Запросите новую.')
    if (params.get('error') === 'oauth') setError('Не удалось войти через Google или Discord. Попробуйте ещё раз.')
    if (params.get('registered') === '1') setNotice('Аккаунт создан. Теперь войдите.')
    const e = params.get('email')
    if (e) setEmail(e)
  }, [])

  const sendEmail = async (kind: 'reset' | 'confirm') => {
    if (!email) { setError('Введите email выше'); return }
    setError(''); setNotice('')
    const supabase = createClient()
    const origin = window.location.origin
    const { error } = kind === 'reset'
      ? await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/callback?next=/reset-password` })
      : await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${origin}/auth/callback` } })
    if (error) setError(authErrorMessage(error))
    else setNotice(kind === 'reset'
      ? 'Если такой аккаунт есть, мы отправили письмо со ссылкой для смены пароля.'
      : 'Если почта ещё не подтверждена, мы отправили письмо с кодом повторно.')
    if (!error && kind === 'confirm') router.push(`/verify?email=${encodeURIComponent(email)}`)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    const supabase = createClient()
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      if (error.code === 'email_not_confirmed' || error.message === 'Email not confirmed') {
        // Почта не подтверждена: отправляем новый код и ведём на страницу ввода кода
        await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${window.location.origin}/auth/callback` } })
        router.push(`/verify?email=${encodeURIComponent(email)}`)
        return
      }
      setError(authErrorMessage(error))
      setLoading(false)
    } else {
      router.push('/catalog')
      router.refresh()
    }
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center px-4" style={{ background: '#111' }}>
      <AnimatedBg />
      <div
        className="relative z-10 w-full max-w-md rounded-2xl p-8"
        style={{ background: 'rgba(25,25,25,0.85)', backdropFilter: 'blur(12px)', boxShadow: '0 8px 32px rgba(0,0,0,0.6)' }}
      >
        <h1 className="logo-gradient text-2xl font-bold mb-1" style={{ fontFamily: 'Rubik, sans-serif' }}>
          Aniori
        </h1>
        <p className="text-[#888] text-sm mb-8">Войдите в аккаунт</p>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label className="block text-sm text-[#aaa] mb-1.5">Email</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              className="input-aniori"
            />
          </div>
          <div>
            <label className="block text-sm text-[#aaa] mb-1.5">Пароль</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              className="input-aniori"
            />
          </div>

          {error && <p className="text-red-400 text-sm">{error}</p>}
          {notice && <p className="text-emerald-300 text-sm">{notice}</p>}

          <button
            type="submit"
            disabled={loading}
            className="btn-shimmer mt-2 py-3 rounded-lg text-white font-medium border-none cursor-pointer disabled:opacity-50"
          >
            {loading ? 'Входим...' : 'Войти'}
          </button>
        </form>

        <div className="mt-5"><OAuthButtons /></div>

        <div className="flex justify-between gap-3 text-xs mt-4">
          <button type="button" onClick={() => sendEmail('reset')} className="text-[#888] hover:text-white transition-colors bg-transparent border-none cursor-pointer p-0">
            Забыли пароль?
          </button>
          <button type="button" onClick={() => sendEmail('confirm')} className="text-[#888] hover:text-white transition-colors bg-transparent border-none cursor-pointer p-0">
            Письмо не пришло?
          </button>
        </div>

        <p className="text-center text-sm text-[#777] mt-6">
          Нет аккаунта?{' '}
          <Link href="/register" className="text-[#aaa] hover:text-white transition-colors">
            Зарегистрироваться
          </Link>
        </p>
      </div>
    </div>
  )
}
