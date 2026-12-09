'use client'

import { useEffect, useRef, useState } from 'react'
import { useChat, type SettingsSection } from './ChatProvider'
import ProfileCard from './ProfileCard'
import Avatar from './Avatar'
import { Btn } from './UserPopout'
import * as api from '@/lib/social/api'
import { displayName, LIMITS, PRESENCE_META, type Presence, type ProfileEdit, type PublicProfile } from '@/lib/social/types'
import { logout } from '@/app/auth/actions'
import { clearUserCache } from '@/lib/sync/userSync'

const ACCENTS = ['#8b8bf5', '#5b9cf5', '#3fbf9f', '#7fcf5a', '#f0b232', '#f2784b', '#e5484d', '#e05fa8', '#b07cf0', '#9a9aa5']
const BANNERS = ['#3a3a4a', '#1f3b5c', '#24493d', '#4b3a1e', '#5a2630', '#4a2a5a', '#2b2b2b', '#111114']
const STATUS_EMOJI = ['😊', '🎬', '🍿', '📺', '🎮', '📚', '😴', '🔥', '💤', '🎧', '🌸', '⚔️', '🍜', '✨', '🌙', '💀']

const NAV: { id: SettingsSection; label: string }[] = [
  { id: 'account', label: 'Моя учётная запись' },
  { id: 'profile', label: 'Профиль' },
  { id: 'status', label: 'Статус' },
]

const EDIT_KEYS: (keyof ProfileEdit)[] = [
  'display_name', 'pronouns', 'avatar_url', 'banner_url', 'banner_color', 'accent_color', 'about_me', 'custom_status', 'custom_status_emoji',
]

function pickEdit(p: PublicProfile): ProfileEdit {
  return Object.fromEntries(EDIT_KEYS.map(k => [k, p[k]])) as ProfileEdit
}

export default function SettingsModal() {
  const { settingsOpen, closeSettings, settingsSection, me } = useChat()
  const [section, setSection] = useState<SettingsSection>(settingsSection)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (settingsOpen) setSection(settingsSection)
  }, [settingsOpen, settingsSection])

  useEffect(() => {
    if (!settingsOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeSettings()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [settingsOpen, closeSettings])

  if (!settingsOpen || !me) return null

  return (
    <div className="fixed inset-0 z-[1300] flex chat-fade" style={{ background: '#1b1b1f' }}>
      {/* Навигация */}
      <nav className="hidden sm:flex flex-[1_0_200px] justify-end" style={{ background: '#151518' }}>
        <div className="w-[220px] py-14 px-2">
          <p className="text-[11px] font-bold uppercase tracking-wide px-2.5 mb-1.5" style={{ color: '#8d8d98' }}>Настройки пользователя</p>
          {NAV.map(n => (
            <button key={n.id} onClick={() => setSection(n.id)}
              className="w-full text-left px-2.5 py-1.5 rounded mb-0.5 text-[15px] transition-colors"
              style={{ background: section === n.id ? '#2c2c33' : undefined, color: section === n.id ? '#fff' : '#b5b5be' }}>
              {n.label}
            </button>
          ))}
          <div className="h-px mx-2.5 my-2" style={{ background: '#26262c' }} />
          <button onClick={() => { clearUserCache(); logout() }}
            className="w-full text-left px-2.5 py-1.5 rounded text-[15px] hover:bg-white/5 flex items-center justify-between"
            style={{ color: '#f87171' }}>
            Выйти <i className="ti ti-logout" />
          </button>
        </div>
      </nav>

      {/* Содержимое */}
      <div className="flex-[1_1_800px] flex overflow-y-auto chat-scroll">
        <div className="w-full max-w-[740px] px-5 sm:px-10 py-14 relative">
          <div className="sm:hidden flex gap-2 mb-6 overflow-x-auto">
            {NAV.map(n => (
              <button key={n.id} onClick={() => setSection(n.id)} className="px-3 py-1.5 rounded text-sm whitespace-nowrap"
                style={{ background: section === n.id ? '#2c2c33' : '#151518', color: '#fff' }}>{n.label}</button>
            ))}
          </div>
          {section === 'account' && <AccountSection onEditProfile={() => setSection('profile')} />}
          {section === 'profile' && <ProfileSection />}
          {section === 'status' && <StatusSection />}
        </div>
        <div className="hidden md:block pt-14 pr-5">
          <button onClick={closeSettings} className="flex flex-col items-center gap-1 group" title="Закрыть (Esc)">
            <span className="w-9 h-9 rounded-full border-2 flex items-center justify-center text-lg group-hover:bg-white/10"
              style={{ borderColor: '#6d6d78', color: '#b5b5be' }}>✕</span>
            <span className="text-xs font-semibold" style={{ color: '#6d6d78' }}>ESC</span>
          </button>
        </div>
      </div>
      <button onClick={closeSettings} className="md:hidden fixed top-4 right-4 w-9 h-9 rounded-full flex items-center justify-center text-white" style={{ background: '#2c2c33' }}>✕</button>
    </div>
  )
}

function H({ children }: { children: React.ReactNode }) {
  return <h2 className="text-xl font-semibold text-white mb-5">{children}</h2>
}

function Label({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <div className="mb-2">
      <p className="text-xs font-bold uppercase tracking-wide" style={{ color: '#b5b5be' }}>{children}</p>
      {hint && <p className="text-xs mt-0.5" style={{ color: '#7d7d88' }}>{hint}</p>}
    </div>
  )
}

const inputCls = 'w-full rounded-md px-3 py-2.5 text-[15px] text-white outline-none border border-transparent focus:border-[#5b5bd6] transition-colors'
const inputStyle = { background: '#0e0e10' }

function AccountSection({ onEditProfile }: { onEditProfile: () => void }) {
  const { me, db, meId, presenceOf } = useChat()
  const [username, setUsername] = useState(me?.username ?? '')
  const [editing, setEditing] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [email, setEmail] = useState('')

  useEffect(() => {
    db.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ''))
  }, [db])

  if (!me) return null

  const saveUsername = async () => {
    const v = username.trim()
    if (!/^[A-Za-z0-9_]{3,32}$/.test(v)) {
      setMsg({ ok: false, text: 'Имя пользователя: 3–32 символа, только латиница, цифры и _.' })
      return
    }
    const { error } = await db.from('profiles').update({ username: v }).eq('id', meId)
    if (error) {
      setMsg({ ok: false, text: error.code === '23505' ? 'Это имя уже занято.' : 'Не удалось сохранить имя.' })
      return
    }
    setMsg({ ok: true, text: 'Имя пользователя обновлено. Перезагрузите страницу, чтобы увидеть его везде.' })
    setEditing(false)
  }

  const masked = email ? email.replace(/^(.{2}).*(@.*)$/, '$1•••••$2') : '—'

  return (
    <>
      <H>Моя учётная запись</H>
      <div className="rounded-xl overflow-hidden" style={{ background: '#111114' }}>
        <div style={{ height: 100, background: me.banner_url ? `url(${JSON.stringify(me.banner_url)}) center/cover` : me.banner_color }} />
        <div className="px-4 pb-4 flex items-end gap-4" style={{ marginTop: -36 }}>
          <div className="rounded-full p-1.5" style={{ background: '#111114' }}>
            <Avatar profile={me} size={80} presence={presenceOf(meId)} ringColor="#111114" />
          </div>
          <p className="text-xl font-semibold text-white pb-3 flex-1 truncate">{displayName(me)}</p>
          <div className="pb-3"><Btn onClick={onEditProfile}>Редактировать профиль</Btn></div>
        </div>
        <div className="mx-4 mb-4 rounded-lg p-4 flex flex-col gap-5" style={{ background: '#1b1b1f' }}>
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold uppercase" style={{ color: '#b5b5be' }}>Имя пользователя</p>
              {editing ? (
                <input value={username} onChange={e => setUsername(e.target.value)} maxLength={32} className={`${inputCls} mt-1`} style={inputStyle} autoFocus
                  onKeyDown={e => e.key === 'Enter' && saveUsername()} />
              ) : <p className="text-white">{me.username}</p>}
            </div>
            {editing
              ? <div className="flex gap-2"><Btn variant="secondary" onClick={() => { setEditing(false); setUsername(me.username) }}>Отмена</Btn><Btn onClick={saveUsername}>Сохранить</Btn></div>
              : <Btn variant="secondary" onClick={() => { setEditing(true); setMsg(null) }}>Изменить</Btn>}
          </div>
          <div>
            <p className="text-xs font-bold uppercase" style={{ color: '#b5b5be' }}>Электронная почта</p>
            <p className="text-white">{masked}</p>
          </div>
          {msg && <p className="text-sm" style={{ color: msg.ok ? '#3fbf7f' : '#f87171' }}>{msg.text}</p>}
        </div>
      </div>
      <p className="text-sm mt-6" style={{ color: '#7d7d88' }}>
        Друзья находят вас по имени пользователя. Отображаемое имя, аватар и баннер меняются во вкладке «Профиль».
      </p>
    </>
  )
}

function ProfileSection() {
  const { me, meId, db, presenceOf, updateProfile } = useChat()
  const [draft, setDraft] = useState<ProfileEdit>(() => pickEdit(me!))
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState<'avatar' | 'banner' | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const avatarInput = useRef<HTMLInputElement>(null)
  const bannerInput = useRef<HTMLInputElement>(null)

  if (!me) return null
  const original = pickEdit(me)
  const dirty = EDIT_KEYS.some(k => draft[k] !== original[k])
  const set = <K extends keyof ProfileEdit>(k: K, v: ProfileEdit[K]) => setDraft(d => ({ ...d, [k]: v }))

  const upload = async (kind: 'avatar' | 'banner', file?: File) => {
    if (!file) return
    setUploading(kind); setErr(null)
    try {
      const url = await api.uploadImage(db, meId, kind, file)
      set(kind === 'avatar' ? 'avatar_url' : 'banner_url', url)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setUploading(null)
    }
  }

  const save = async () => {
    setSaving(true); setErr(null)
    try {
      const patch = Object.fromEntries(EDIT_KEYS.filter(k => draft[k] !== original[k]).map(k => [k, draft[k]])) as Partial<ProfileEdit>
      await updateProfile(patch)
    } catch (e) {
      setErr(api.humanError(e))
    } finally {
      setSaving(false)
    }
  }

  const preview: PublicProfile = { ...me, ...draft }

  return (
    <div>
      <H>Профиль</H>
      <div className="flex flex-col lg:flex-row gap-8">
        <div className="flex-1 min-w-0 flex flex-col gap-6">
          <div>
            <Label>Отображаемое имя</Label>
            <input value={draft.display_name} maxLength={LIMITS.displayName} placeholder={me.username}
              onChange={e => set('display_name', e.target.value)} className={inputCls} style={inputStyle} />
          </div>

          <div>
            <Label>Местоимения</Label>
            <input value={draft.pronouns} maxLength={LIMITS.pronouns} placeholder="Например: она/её"
              onChange={e => set('pronouns', e.target.value)} className={inputCls} style={inputStyle} />
          </div>

          <div className="h-px" style={{ background: '#26262c' }} />

          <div>
            <Label hint="PNG, JPG, WEBP или GIF, до 5 МБ">Аватар</Label>
            <div className="flex gap-2">
              <Btn onClick={() => avatarInput.current?.click()} disabled={uploading === 'avatar'}>
                {uploading === 'avatar' ? 'Загружаем…' : 'Сменить аватар'}
              </Btn>
              {draft.avatar_url && <Btn variant="secondary" onClick={() => set('avatar_url', '')}>Удалить аватар</Btn>}
            </div>
            <input ref={avatarInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden
              onChange={e => { upload('avatar', e.target.files?.[0]); e.target.value = '' }} />
          </div>

          <div>
            <Label hint="Картинка или цвет, рекомендуемый размер 680×240">Баннер</Label>
            <div className="flex gap-2 mb-3">
              <Btn onClick={() => bannerInput.current?.click()} disabled={uploading === 'banner'}>
                {uploading === 'banner' ? 'Загружаем…' : 'Загрузить картинку'}
              </Btn>
              {draft.banner_url && <Btn variant="secondary" onClick={() => set('banner_url', '')}>Убрать картинку</Btn>}
            </div>
            <input ref={bannerInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden
              onChange={e => { upload('banner', e.target.files?.[0]); e.target.value = '' }} />
            <ColorRow colors={BANNERS} value={draft.banner_color} onChange={v => set('banner_color', v)} />
          </div>

          <div>
            <Label hint="Цвет рамки карточки, имени в чате и аватара без картинки">Цвет оформления</Label>
            <ColorRow colors={ACCENTS} value={draft.accent_color} onChange={v => set('accent_color', v)} />
          </div>

          <div className="h-px" style={{ background: '#26262c' }} />

          <div>
            <Label hint="Расскажите о себе: любимые жанры, что смотрите сейчас">Обо мне</Label>
            <div className="relative">
              <textarea value={draft.about_me} maxLength={LIMITS.aboutMe} rows={4}
                onChange={e => set('about_me', e.target.value)} className={`${inputCls} resize-none`} style={inputStyle} />
              <span className="absolute right-2 bottom-2 text-xs" style={{ color: '#7d7d88' }}>{LIMITS.aboutMe - draft.about_me.length}</span>
            </div>
          </div>
          {err && <p className="text-sm" style={{ color: '#f87171' }}>{err}</p>}
        </div>

        <div className="lg:w-[300px] flex-shrink-0">
          <Label>Предпросмотр</Label>
          <ProfileCard profile={preview} presence={presenceOf(meId)} />
        </div>
      </div>

      {/* Плашка несохранённых изменений */}
      {dirty && (
        <div className="sticky bottom-4 mt-8 chat-pop">
          <div className="flex items-center gap-3 rounded-lg px-4 py-2.5 shadow-2xl" style={{ background: '#0e0e10' }}>
            <p className="flex-1 text-sm text-white">Осторожно, есть несохранённые изменения!</p>
            <button onClick={() => setDraft(original)} className="text-sm text-white hover:underline px-2">Сбросить</button>
            <button onClick={save} disabled={saving || !!uploading}
              className="text-sm font-medium px-4 py-2 rounded-md text-white disabled:opacity-60" style={{ background: '#2f9e6a' }}>
              {saving ? 'Сохраняем…' : 'Сохранить изменения'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function ColorRow({ colors, value, onChange }: { colors: string[]; value: string; onChange: (v: string) => void }) {
  const custom = !colors.includes(value.toLowerCase())
  return (
    <div className="flex flex-wrap gap-2 items-center">
      {colors.map(c => (
        <button key={c} onClick={() => onChange(c)} title={c}
          className="w-9 h-9 rounded-md flex items-center justify-center text-white text-sm transition-transform hover:scale-105"
          style={{ background: c, boxShadow: value.toLowerCase() === c ? '0 0 0 2px #1b1b1f, 0 0 0 4px #fff' : undefined }}>
          {value.toLowerCase() === c && '✓'}
        </button>
      ))}
      <label className="relative w-9 h-9 rounded-md cursor-pointer flex items-center justify-center overflow-hidden"
        title="Свой цвет"
        style={{ background: custom ? value : 'conic-gradient(#e5484d, #f0b232, #3fbf7f, #5b9cf5, #b07cf0, #e5484d)', boxShadow: custom ? '0 0 0 2px #1b1b1f, 0 0 0 4px #fff' : undefined }}>
        <i className="ti ti-color-picker text-white drop-shadow" />
        <input type="color" value={value} onChange={e => onChange(e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer" />
      </label>
    </div>
  )
}

function StatusSection() {
  const { me, updateProfile, setPresence, presenceOf, meId } = useChat()
  const [emoji, setEmoji] = useState(me?.custom_status_emoji ?? '')
  const [text, setText] = useState(me?.custom_status ?? '')
  const [saved, setSaved] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  if (!me) return null
  const chosen: Presence = me.presence !== 'offline' ? me.presence : 'online'

  const save = async (e = emoji, t = text) => {
    setErr(null)
    try {
      await updateProfile({ custom_status: t.trim(), custom_status_emoji: e })
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch (x) {
      setErr(api.humanError(x))
    }
  }

  return (
    <>
      <H>Статус</H>
      <Label>Сетевой статус</Label>
      <div className="flex flex-col gap-1 mb-8">
        {(['online', 'idle', 'dnd', 'invisible'] as Presence[]).map(p => (
          <button key={p} onClick={() => setPresence(p)}
            className="flex items-center gap-3 px-3 py-2.5 rounded-md text-left transition-colors"
            style={{ background: chosen === p ? '#2c2c33' : '#151518' }}>
            <span className="w-3 h-3 rounded-full" style={{ background: PRESENCE_META[p].color }} />
            <span className="flex-1">
              <span className="block text-white text-[15px]">{PRESENCE_META[p].label}</span>
              {PRESENCE_META[p].hint && <span className="block text-xs" style={{ color: '#8d8d98' }}>{PRESENCE_META[p].hint}</span>}
            </span>
            {chosen === p && <i className="ti ti-check text-white" />}
          </button>
        ))}
      </div>

      <Label hint="Видят друзья в списке, в переписке и в вашей карточке">Свой статус</Label>
      <div className="flex gap-1 flex-wrap mb-3">
        {STATUS_EMOJI.map(e => (
          <button key={e} onClick={() => setEmoji(emoji === e ? '' : e)}
            className="w-9 h-9 rounded-md text-xl transition"
            style={{ background: emoji === e ? '#2c2c33' : 'transparent', filter: emoji && emoji !== e ? 'grayscale(0.7) opacity(0.6)' : undefined }}>
            {e}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2 rounded-md px-3" style={inputStyle}>
        <span className="text-xl w-7 text-center">{emoji || '💬'}</span>
        <input value={text} onChange={e => setText(e.target.value)} maxLength={LIMITS.customStatus}
          placeholder="Например: смотрю «Фрирен»" onKeyDown={e => e.key === 'Enter' && save()}
          className="flex-1 bg-transparent outline-none py-2.5 text-white text-[15px]" />
        {(text || emoji) && <button onClick={() => { setText(''); setEmoji(''); save('', '') }} title="Очистить" className="text-[#8d8d98] hover:text-white">✕</button>}
      </div>
      <div className="flex items-center gap-3 mt-4">
        <Btn onClick={() => save()}>Сохранить статус</Btn>
        {saved && <span className="text-sm" style={{ color: '#3fbf7f' }}>Сохранено ✓</span>}
        {err && <span className="text-sm" style={{ color: '#f87171' }}>{err}</span>}
      </div>

      <div className="mt-8">
        <Label>Так вас видят друзья</Label>
        <div className="flex items-center gap-3 rounded-lg px-3 py-2.5" style={{ background: '#151518' }}>
          <Avatar profile={me} size={36} presence={presenceOf(meId)} ringColor="#151518" />
          <div className="min-w-0">
            <p className="text-white font-semibold text-[15px] truncate">{displayName(me)}</p>
            <p className="text-[13px] truncate" style={{ color: '#8d8d98' }}>
              {text.trim() ? `${emoji} ${text}` : PRESENCE_META[presenceOf(meId)].label}
            </p>
          </div>
        </div>
      </div>
    </>
  )
}
