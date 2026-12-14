import 'server-only'
import type { AuthState } from '@/lib/auth/session'
import { type LogisticsBoard, loadLogisticsBoard, type TeacherRow } from './load'
import { type PendingReason, pendingReasons } from './model'

export type { PendingReason }

/**
 * Lista consolidada de confirmações pendentes (B3): nos módulos futuros das turmas ativas, quem ainda não confirmou a
 * participação (a convidar ou convidado, inclusive sem registro) e quem está marcado "a confirmar" na programação
 * acadêmica (equipe do módulo ou atividades). Só leitura; a coordenação vê só a própria turma (RLS).
 */
export type PendingRow = { row: TeacherRow; reasons: PendingReason[] }
export type PendingModule = { id: string; label: string; title: string; start: string | null; end: string | null; cohortName: string; rows: PendingRow[] }
export type PendingConfirmations = {
  board: LogisticsBoard
  modules: PendingModule[]
  counts: { participation: number; academic: number; teachers: number }
}

export async function loadPendingConfirmations(auth: AuthState, cohortId?: string): Promise<PendingConfirmations | null> {
  const board = await loadLogisticsBoard(auth, { scope: 'futuros', cohortId })
  if (!board) return null
  const modules = board.modules
    .map((m) => ({
      id: m.id,
      label: m.label,
      title: m.title,
      start: m.start,
      end: m.end,
      cohortName: m.cohortName,
      rows: m.rows.map((row) => ({ row, reasons: pendingReasons(row) })).filter((x) => x.reasons.length),
    }))
    .filter((m) => m.rows.length)
  const all = modules.flatMap((m) => m.rows)
  return {
    board,
    modules,
    counts: {
      participation: all.filter((x) => x.reasons.includes('a_convidar') || x.reasons.includes('convidado')).length,
      academic: all.filter((x) => x.reasons.includes('programacao')).length,
      teachers: new Set(all.map((x) => x.row.facultyId)).size,
    },
  }
}
