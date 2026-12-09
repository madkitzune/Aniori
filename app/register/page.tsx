'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import AnimatedBg from '@/components/AnimatedBg'
import { authErrorMessage } from '@/lib/auth-errors'

export default function RegisterPage() {
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [sentTo, setSentTo] = useState('')
  const router = useRouter()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    // Тот же формат, что принимает таблица profiles (см. supabase/migrations)
    if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) {
      setError('Имя: 3–24 символа, латиница, цифры и _')
      return
    }
    if (password.length < 6) {
      setError('Пароль должен быть не менее 6 символов')
      return
    }
    setLoading(true)
    setError('')
    const supabase = createClient()
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { username },
        // Ссылка из письма вернёт на этот же сайт, а не на Site URL из настроек Supabase
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    })
    setLoading(false)
    if (error) {
      setError(authErrorMessage(error))
      return
    }
    // При включённом подтверждении почты Supabase не сообщает, что email уже занят:
    // он возвращает пользователя без identities и не отправляет письмо.
    if (data.user && data.user.identities?.length === 0) {
      setError('Этот email уже зарегистрирован. Войдите или восстановите пароль.')
      return
    }
    if (!data.session) {
      // Нужно подтвердить почту: сессии ещё нет, кнопка «Войти» в шапке останется
      setSentTo(email)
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
        <h1 className="logo-gradient text-2xl font-bold mb-1" style={{ fontFamily: 'Rubik, sans-serif' }}>
          Aniori
        </h1>
        <p className="text-[#888] text-sm mb-8">Создайте аккаунт</p>

        {sentTo ? (
          <div className="flex flex-col gap-3 text-sm text-[#bbb]">
            <p>
              Мы отправили письмо на <span className="text-white">{sentTo}</span>.
              Откройте ссылку из письма, чтобы подтвердить почту, и после этого войдите.
            </p>
            <p className="text-[#777]">Письма нет? Проверьте папку «Спам» или зарегистрируйтесь ещё раз через пару минут.</p>
            <Link href="/login" className="btn-shimmer mt-2 py-3 rounded-lg text-white font-medium text-center" style={{ textDecoration: 'none' }}>
              Перейти ко входу
            </Link>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label className="block text-sm text-[#aaa] mb-1.5">Имя пользователя</label>
            <input
              type="text"
              value={username}
              onChange={e => setUsername(e.target.value)}
              placeholder="Otaku123"
              required
              className="input-aniori"
            />
          </div>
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
              placeholder="Минимум 6 символов"
              required
              className="input-aniori"
            />
          </div>

          {error && <p className="text-red-400 text-sm">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="btn-shimmer mt-2 py-3 rounded-lg text-white font-medium border-none cursor-pointer disabled:opacity-50"
          >
            {loading ? 'Регистрируемся...' : 'Зарегистрироваться'}
          </button>
        </form>
        )}

        <p className="text-center text-sm text-[#777] mt-6">
          Уже есть аккаунт?{' '}
          <Link href="/login" className="text-[#aaa] hover:text-white transition-colors">
            Войти
          </Link>
        </p>
      </div>
    </div>
  )
}
