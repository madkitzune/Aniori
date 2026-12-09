import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// Сюда ведут ссылки из писем Supabase: подтверждение почты и сброс пароля.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const next = searchParams.get('next')
  // Разрешаем только относительные пути внутри сайта (без //evil.com)
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null

  // Отмена или ошибка у Google/Discord: провайдер возвращает ?error=...
  if (searchParams.get('error')) {
    return NextResponse.redirect(`${origin}/login?error=oauth`)
  }
  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=link`)
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.exchangeCodeForSession(code)
  if (error) {
    return NextResponse.redirect(`${origin}/login?error=link`)
  }

  return NextResponse.redirect(`${origin}${safeNext ?? '/catalog'}`)
}
