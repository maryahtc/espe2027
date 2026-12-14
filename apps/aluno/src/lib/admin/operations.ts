import 'server-only'
import { createSupabaseServerClient } from '@portal/db/server'
import type { AuthState } from '@/lib/auth/session'
import { loadPendingConfirmations } from '@/lib/logistics/confirmations'
import { tasksReady } from '@/lib/tasks/schema'
import { equipmentIndicators, materialIndicators, type OperationsIndicators, type TaskRow } from './operations-model'

export type { OperationsIndicators }

/**
 * B3 — indicadores de operação do painel do Admin. Professores: módulos futuros das turmas ativas (participação e
 * marcações "a confirmar" da programação). Materiais e equipamentos: SÓ o que está no quadro de pendências (não é
 * estoque). Quando não há dado, devolve `null` para a tela dizer "informação não disponível" em vez de mostrar zero.
 */
export async function loadOperationsIndicators(auth: AuthState): Promise<OperationsIndicators> {
  const [pending, ready] = await Promise.all([loadPendingConfirmations(auth), tasksReady()])
  let rows: TaskRow[] = []
  if (ready) {
    const db = await createSupabaseServerClient()
    const { data } = db ? await db.from('admin_tasks').select('category, status, quantity_needed, quantity_available').in('category', ['materiais', 'equipamentos']) : { data: [] }
    rows = (data ?? []) as TaskRow[]
  }
  const s = pending?.board.summary
  return {
    teachers:
      pending && s && s.teachers
        ? { confirmed: s.confirmed, total: s.teachers - s.out, awaiting: s.toConfirm, academicTentative: pending.counts.academic }
        : null,
    materials: ready ? materialIndicators(rows) : null,
    equipment: ready ? equipmentIndicators(rows) : null,
  }
}
