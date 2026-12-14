import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PendingConfirmationsPage } from '@/components/logistics/PendingConfirmationsPage'
import { requireUser } from '@/lib/auth/session'

export const metadata: Metadata = { title: 'Confirmações pendentes' }

/** B3 — confirmações pendentes da turma que a coordenação acompanha (só consulta). */
export default async function CoordinationPendingConfirmations() {
  const auth = await requireUser(['coordenacao', 'admin'])
  if (!auth) notFound()
  return <PendingConfirmationsPage auth={auth} back="/coordenacao/professores" eyebrow="Coordenação" />
}
