import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import ChatProvider from '@/components/chat/ChatProvider'
import ChatShell from '@/components/chat/ChatShell'

export const metadata: Metadata = { title: 'Сообщения — Aniori' }

export default async function ChatLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  return (
    <ChatProvider meId={user.id}>
      <ChatShell>{children}</ChatShell>
    </ChatProvider>
  )
}
