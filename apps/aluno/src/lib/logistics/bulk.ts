import 'server-only'
import { createSupabaseServerClient } from '@portal/db/server'
import type { AuthState } from '@/lib/auth/session'
import { trackingCohorts } from '@/lib/tracking/load'
import { LODGING, type Lodging, PARTICIPATION, type Participation, TRAVEL, type Travel } from './model'

/**
 * Edição em vários módulos (Admin): carrega os módulos que podem ser escolhidos para um professor e calcula a prévia
 * pela MESMA função do banco que aplica (logistics_bulk_plan), para a prévia nunca divergir do que será gravado.
 */

export type BulkModule = {
  id: string
  label: string
  cohortName: string
  start: string | null
  /** Professor está na equipe ou na programação do módulo (aparece na agenda dele). */
  linked: boolean
  hasRecord: boolean
}
export type BulkChoice = {
  modules: string[]
  participation: Participation | null
  travel: Travel | null
  lodging: Lodging | null
  overwrite: boolean
}
export type BulkPlanRow = {
  moduleId: string
  action: 'criar' | 'atualizar' | 'preservar' | 'sem_mudanca'
  cur: { participation: Participation | null; travel: Travel | null; lodging: Lodging | null }
  next: { participation: Participation; travel: Travel; lodging: Lodging }
}

const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v)
const pick = <T extends string>(v: string | undefined, all: readonly T[]): T | null => (v && (all as readonly string[]).includes(v) ? (v as T) : null)

/** Lê a escolha da URL (GET da prévia). "" = não alterar. */
export function parseChoice(sp: Record<string, string | string[] | undefined>): BulkChoice {
  const raw = sp.m
  const modules = [...new Set((Array.isArray(raw) ? raw : raw ? [raw] : []).filter(isId))].slice(0, 200)
  const one = (k: string) => {
    const v = sp[k]
    return Array.isArray(v) ? v[0] : v
  }
  return {
    modules,
    participation: pick(one('participacao'), PARTICIPATION),
    travel: pick(one('passagem'), TRAVEL),
    lodging: pick(one('hospedagem'), LODGING),
    overwrite: one('sobrescrever') === '1',
  }
}

export async function loadBulkModules(auth: AuthState, facultyId: string): Promise<BulkModule[]> {
  const db = await createSupabaseServerClient()
  if (!db) return []
  const cohorts = (await trackingCohorts(auth)).filter((c) => c.status === 'ativa')
  if (!cohorts.length) return []
  const name = new Map(cohorts.map((c) => [c.id, c.name]))
  const [{ data: mods }, { data: staff }, { data: sf }, { data: logs }] = await Promise.all([
    db
      .from('modules')
      .select('id, cohort_id, number, title, position, module_days(date)')
      .in('cohort_id', cohorts.map((c) => c.id))
      .neq('status', 'arquivado')
      .order('position'),
    db.from('module_staff').select('module_id').eq('faculty_id', facultyId),
    db.from('session_faculty').select('module_id').eq('faculty_id', facultyId),
    db.from('module_faculty_logistics').select('module_id').eq('faculty_id', facultyId),
  ])
  const linked = new Set([...(staff ?? []), ...(sf ?? [])].map((x) => x.module_id))
  const withRecord = new Set((logs ?? []).map((x) => x.module_id))
  type M = { id: string; cohort_id: string; number: number | null; title: string; position: number; module_days: Array<{ date: string }> }
  return ((mods ?? []) as unknown as M[])
    .map((m) => ({
      id: m.id,
      label: m.number ? `Módulo ${String(m.number).padStart(2, '0')}` : m.title,
      cohortName: name.get(m.cohort_id) ?? '',
      start: m.module_days.map((d) => d.date).sort()[0] ?? null,
      linked: linked.has(m.id),
      hasRecord: withRecord.has(m.id),
      position: m.position,
    }))
    .sort((a, b) => (a.start ?? '9999').localeCompare(b.start ?? '9999') || a.position - b.position)
    .map(({ position: _p, ...m }) => m)
}

export async function bulkPreview(facultyId: string, c: BulkChoice): Promise<{ rows: BulkPlanRow[] } | { error: string }> {
  const db = await createSupabaseServerClient()
  if (!db) return { error: 'Banco indisponível.' }
  const { data, error } = await db.rpc('logistics_bulk_plan', {
    p_faculty_id: facultyId,
    p_module_ids: c.modules,
    p_participation: c.participation,
    p_travel: c.travel,
    p_lodging: c.lodging,
    p_overwrite: c.overwrite,
  })
  if (error) return { error: error.code === '22023' ? error.message : 'Não foi possível calcular a prévia.' }
  return {
    rows: (data ?? []).map((r) => ({
      moduleId: r.module_id,
      action: r.action as BulkPlanRow['action'],
      cur: { participation: r.cur_participation, travel: r.cur_travel, lodging: r.cur_lodging },
      next: { participation: r.new_participation, travel: r.new_travel, lodging: r.new_lodging },
    })),
  }
}
