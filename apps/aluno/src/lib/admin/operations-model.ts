import { isOpen } from '@/lib/tasks/model'

/** B3 — regras puras dos indicadores de operação (materiais e equipamentos vêm só do quadro de pendências). */
export type OperationsIndicators = {
  teachers: { confirmed: number; total: number; awaiting: number; academicTentative: number } | null
  materials: { missing: number; unknownQuantity: number; open: number } | null
  equipment: { pending: number } | null
}

export type TaskRow = { category: string; status: 'aberta' | 'em_andamento' | 'aguardando' | 'concluida' | 'cancelada'; quantity_needed: number | null; quantity_available: number | null }

/** Regras puras (testadas): falta = quantidade necessária maior que a disponível, com as duas informadas. */
export function materialIndicators(rows: TaskRow[]): OperationsIndicators['materials'] {
  const all = rows.filter((r) => r.category === 'materiais')
  if (!all.length) return null
  const open = all.filter(isOpen)
  const known = open.filter((r) => r.quantity_needed != null && r.quantity_available != null)
  return {
    open: open.length,
    missing: known.filter((r) => Number(r.quantity_needed) > Number(r.quantity_available)).length,
    unknownQuantity: open.length - known.length,
  }
}
export function equipmentIndicators(rows: TaskRow[]): OperationsIndicators['equipment'] {
  const all = rows.filter((r) => r.category === 'equipamentos')
  if (!all.length) return null
  return { pending: all.filter(isOpen).length }
}

