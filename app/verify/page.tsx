'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import AnimatedBg from '@/components/AnimatedBg'
import { createClient } from '@/lib/supabase/client'
import { authErrorMessage } from '@/lib/auth-errors'

const RESEND_COOLDOWN_S = 60

// Подтверждение почты кодом из письма. Сюда ведут регистрация и вход с неподтверждённой почтой.
export default function VerifyPage() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [emailFromLink, setEmailFromLink] = useState(true)
  const router = useRouter()

  useEffect(() => {
    const e = new URLSearchParams(window.location.search).get('email') ?? ''
    setEmail(e)
    setEmailFromLink(Boolean(e))
    if (e) setCooldown(RESEND_COOLDOWN_S)
  }, [])

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown(c => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  const verify = async (e: React.FormEvent) => {
    e.preventDefault()
    const token = code.replace(/\D/g, '')
    if (token.length < 6) { setError('Введите код из письма'); return }
    setLoading(true)
    setError('')
    const { error } = await createClient().auth.verifyOtp({ email, token, type: 'email' })
    setLoading(false)
    if (error) {
      setError(error.code === 'otp_expired' || /expired|invalid/i.test(error.message)
        ? 'Код неверный или устарел. Запросите новый.'
        : authErrorMessage(error))
      return
    }
    // Код верный: Supabase сразу создаёт сессию, отдельный вход не нужен
    router.push('/catalog')
    router.refresh()
  }

  const resend = async () => {
    if (!email) { setError('Введите email'); return }
    setError(''); setNotice('')
    const { error } = await createClient().auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    })
    if (error) { setError(authErrorMessage(error)); return }
    setNotice('Новый код отправлен.')
    setCooldown(RESEND_COOLDOWN_S)
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center px-4" style={{ background: '#111' }}>
      <AnimatedBg />
      <div
        className="relative z-10 w-full max-w-md rounded-2xl p-8"
        style={{ background: 'rgba(25,25,25,0.85)', backdropFilter: 'blur(12px)', boxShadow: '0 8px 32px rgba(0,0,0,0.6)' }}
      >
        <h1 className="logo-gradient text-2xl font-bold mb-1" style={{ fontFamily: 'Rubik, sans-serif' }}>Aniori</h1>
        <p className="text-[#888] text-sm mb-6">Подтверждение почты</p>

        <p className="text-sm text-[#bbb] mb-5">
          Мы отправили код на {email ? <span className="text-white">{email}</span> : 'вашу почту'}.
          Введите его ниже. Письмо может попасть в «Спам».
        </p>

        <form onSubmit={verify} className="flex flex-col gap-4">
          {!emailFromLink && (
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              className="input-aniori"
            />
          )}
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 10))}
            placeholder="123456"
            autoFocus
            className="input-aniori text-center"
            style={{ fontSize: 24, letterSpacing: '0.4em' }}
          />
          {error && <p className="text-red-400 text-sm">{error}</p>}
          {notice && <p className="text-emerald-300 text-sm">{notice}</p>}
          <button
            type="submit"
            disabled={loading}
            className="btn-shimmer mt-1 py-3 rounded-lg text-white font-medium border-none cursor-pointer disabled:opacity-50"
          >
            {loading ? 'Проверяем...' : 'Подтвердить'}
          </button>
        </form>

        <div className="flex justify-between gap-3 text-xs mt-5">
          <button
            type="button"
            onClick={resend}
            disabled={cooldown > 0}
            className="text-[#888] hover:text-white transition-colors bg-transparent border-none cursor-pointer p-0 disabled:opacity-50 disabled:cursor-default"
          >
            {cooldown > 0 ? `Отправить код ещё раз (${cooldown} с)` : 'Отправить код ещё раз'}
          </button>
          <Link href="/login" className="text-[#888] hover:text-white transition-colors">Ко входу</Link>
        </div>
      </div>
    </div>
  )
}
