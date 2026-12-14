import { describe, expect, it } from 'vitest'
import { equipmentIndicators, materialIndicators, type TaskRow } from '@/lib/admin/operations-model'
import { pendingReasons } from '@/lib/logistics/model'

const t = (over: Partial<TaskRow>): TaskRow => ({ category: 'materiais', status: 'aberta', quantity_needed: null, quantity_available: null, ...over })

describe('B3: materiais e equipamentos (quadro de pendências)', () => {
  it('sem nenhum material registrado: informação não disponível (null), não zero', () => {
    expect(materialIndicators([])).toBeNull()
    expect(materialIndicators([t({ category: 'equipamentos' })])).toBeNull()
    expect(equipmentIndicators([t({})])).toBeNull()
  })
  it('falta = necessária > disponível, com as duas quantidades informadas; sem quantidade é contado à parte', () => {
    const r = materialIndicators([
      t({ quantity_needed: 10, quantity_available: 4 }),
      t({ quantity_needed: 5, quantity_available: 5 }),
      t({ quantity_needed: 3 }),
      t({ quantity_needed: 10, quantity_available: 0, status: 'concluida' }),
      t({ quantity_needed: 10, quantity_available: 0, status: 'cancelada' }),
    ])
    expect(r).toEqual({ open: 3, missing: 1, unknownQuantity: 1 })
  })
  it('equipamentos pendentes = pendências abertas (aberta, em andamento, aguardando)', () => {
    expect(equipmentIndicators([t({ category: 'equipamentos' }), t({ category: 'equipamentos', status: 'aguardando' }), t({ category: 'equipamentos', status: 'concluida' })])).toEqual({ pending: 2 })
    expect(equipmentIndicators([t({ category: 'equipamentos', status: 'concluida' })])).toEqual({ pending: 0 })
  })
})

describe('B3: confirmações pendentes', () => {
  const r = (participation: 'a_convidar' | 'convidado' | 'confirmado' | 'recusado' | 'cancelado', staff = false, sessions = 0) => ({ logistics: { participation }, tentative: { staff, sessions } })
  it('participação não confirmada entra; confirmado sem marcação não entra', () => {
    expect(pendingReasons(r('a_convidar'))).toEqual(['a_convidar'])
    expect(pendingReasons(r('convidado'))).toEqual(['convidado'])
    expect(pendingReasons(r('confirmado'))).toEqual([])
  })
  it('"a confirmar" na programação entra mesmo com participação confirmada', () => {
    expect(pendingReasons(r('confirmado', false, 2))).toEqual(['programacao'])
    expect(pendingReasons(r('convidado', true))).toEqual(['convidado', 'programacao'])
  })
  it('quem recusou ou foi cancelado não entra', () => {
    expect(pendingReasons(r('recusado', true, 3))).toEqual([])
    expect(pendingReasons(r('cancelado'))).toEqual([])
  })
})
