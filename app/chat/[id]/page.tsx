import { notFound } from 'next/navigation'
import ConversationView from '@/components/chat/ConversationView'

interface Props {
  params: Promise<{ id: string }>
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function ConversationPage({ params }: Props) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  return <ConversationView key={id} conversationId={id} />
}
