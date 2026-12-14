import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PendingConfirmationsPage } from '@/components/logistics/PendingConfirmationsPage'
import { requireUser } from '@/lib/auth/session'

export const metadata: Metadata = { title: 'Confirmações pendentes' }

/** B3 — lista consolidada de confirmações pendentes (todas as turmas ativas). */
export default async function AdminPendingConfirmations() {
  const auth = await requireUser(['admin'])
  if (!auth) notFound()
  return <PendingConfirmationsPage auth={auth} back="/admin/professores" eyebrow="Especialização" />
}
