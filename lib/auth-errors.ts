// Понятные русские сообщения для ошибок Supabase Auth
export function authErrorMessage(error: { message: string; code?: string }): string {
  const code = error.code ?? ''
  const msg = error.message
  if (code === 'invalid_credentials' || msg === 'Invalid login credentials')
    return 'Неверный email или пароль. Если почта не подтверждена или пароль забыт, воспользуйтесь ссылками ниже.'
  if (code === 'email_not_confirmed' || msg === 'Email not confirmed')
    return 'Почта не подтверждена. Откройте ссылку из письма или отправьте его ещё раз.'
  if (code === 'user_already_exists' || msg === 'User already registered')
    return 'Этот email уже зарегистрирован. Войдите или восстановите пароль.'
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit')
    return 'Слишком много попыток. Подождите пару минут и попробуйте снова.'
  if (code === 'weak_password')
    return 'Пароль слишком простой. Используйте не менее 6 символов.'
  if (code === 'same_password')
    return 'Новый пароль совпадает со старым.'
  return msg
}
