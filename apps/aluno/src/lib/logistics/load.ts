import 'server-only'
import { createSupabaseServerClient } from '@portal/db/server'
import { today } from '@/lib/academic/load'
import type { ActivityType, CohortVM, DayPeriod } from '@/lib/academic/model'
import type { AuthState } from '@/lib/auth/session'
import { addDays } from '@/lib/dates'
import { trackingCohorts } from '@/lib/tracking/load'
import { DEFAULT_LOGISTICS, type Logistics, type LogisticsSummary, moduleTeachers, summarize } from './model'
import { logisticsReady } from './schema'

/**
 * Cargas de professores e logística, sempre pela sessão de quem está logado (RLS): Admin vê e edita tudo; coordenação
 * consulta só os módulos (e os contatos) da turma que coordena. Só lê a programação acadêmica, nunca a altera.
 */

export type TeacherRow = {
  facultyId: string
  name: string
  fullName: string
  kind: string
  /** Onde aparece no módulo: equipe (papel) e/ou atividades. */
  inStaff: string | null
  inSessions: number
  contact: { email: string | null; phone: string | null; city: string | null; notes: string | null } | null
  logistics: Logistics
  /** Marcado "a confirmar" na programação acadêmica (equipe do módulo e/ou atividades). Só leitura. */
  tentative: { staff: boolean; sessions: number }
  /** Atividades do professor no módulo (só na agenda individual). */
  activities: Activity[]
}
export type Activity = {
  date: string | null
  period: DayPeriod
  startsAt: string | null
  title: string
  type: ActivityType
  role: string
  tentative: boolean
}
export type ModuleLogistics = {
  id: string
  cohortId: string
  cohortName: string
  label: string
  title: string
  start: string | null
  end: string | null
  rows: TeacherRow[]
  summary: LogisticsSummary
}
export type PersonOption = { key: string; name: string; group: 'academica' | 'operacional'; active: boolean }
export type LogisticsBoard = {
  admin: boolean
  cohorts: CohortVM[]
  cohortId: string | null
  scope: Scope
  modules: ModuleLogistics[]
  summary: LogisticsSummary
  people: PersonOption[]
  faculty: Array<{ id: string; name: string; active: boolean }>
}
export type Scope = 'proximos' | 'futuros' | 'todos'

type LRow = {
  id: string
  module_id: string
  faculty_id: string
  participation: Logistics['participation']
  invited_on: string | null
  answered_on: string | null
  travel: Logistics['travel']
  travel_arrival: string | null
  travel_departure: string | null
  travel_responsible_id: string | null
  travel_responsible_ops_id: string | null
  travel_waiting_on: string | null
  travel_notes: string | null
  lodging: Logistics['lodging']
  lodging_name: string | null
  check_in: string | null
  check_out: string | null
  lodging_responsible_id: string | null
  lodging_responsible_ops_id: string | null
  lodging_waiting_on: string | null
  lodging_notes: string | null
  notes: string | null
}
type RRow = { id: string; travel_locator: string | null; travel_receipt_url: string | null; lodging_locator: string | null; lodging_receipt_url: string | null }
const key = (f: string | null, o: string | null) => (f ? `f:${f}` : o ? `o:${o}` : null)
const toLogistics = (r: LRow, x?: RRow): Logistics => ({
  id: r.id,
  moduleId: r.module_id,
  facultyId: r.faculty_id,
  participation: r.participation,
  invitedOn: r.invited_on,
  answeredOn: r.answered_on,
  travel: r.travel,
  travelArrival: r.travel_arrival,
  travelDeparture: r.travel_departure,
  travelLocator: x?.travel_locator ?? null,
  travelReceiptUrl: x?.travel_receipt_url ?? null,
  travelResponsible: key(r.travel_responsible_id, r.travel_responsible_ops_id),
  travelWaitingOn: r.travel_waiting_on,
  travelNotes: r.travel_notes,
  lodging: r.lodging,
  lodgingName: r.lodging_name,
  checkIn: r.check_in,
  checkOut: r.check_out,
  lodgingLocator: x?.lodging_locator ?? null,
  lodgingReceiptUrl: x?.lodging_receipt_url ?? null,
  lodgingResponsible: key(r.lodging_responsible_id, r.lodging_responsible_ops_id),
  lodgingWaitingOn: r.lodging_waiting_on,
  lodgingNotes: r.lodging_notes,
  notes: r.notes,
})
const LCOLS =
  'id, module_id, faculty_id, participation, invited_on, answered_on, travel, travel_arrival, travel_departure, travel_responsible_id, travel_responsible_ops_id, travel_waiting_on, travel_notes, lodging, lodging_name, check_in, check_out, lodging_responsible_id, lodging_responsible_ops_id, lodging_waiting_on, lodging_notes, notes'
const STAFF_LABEL: Record<string, string> = { principal: 'Principal', docente: 'Docente', equipe_clinica: 'Equipe clínica', coordenacao: 'Coordenação', apoio: 'Apoio' }

export async function loadLogisticsBoard(
  auth: AuthState,
  opts: { cohortId?: string; scope?: Scope; facultyId?: string; withinDays?: number } = {},
): Promise<LogisticsBoard | null> {
  if (auth.role !== 'admin' && auth.role !== 'coordenacao') return null
  if (!(await logisticsReady())) return null
  const supabase = await createSupabaseServerClient()
  if (!supabase) return null
  const cohorts = (await trackingCohorts(auth)).filter((c) => c.status === 'ativa')
  const cohortIds = opts.cohortId ? cohorts.filter((c) => c.id === opts.cohortId).map((c) => c.id) : cohorts.map((c) => c.id)
  const scope: Scope = opts.scope ?? 'proximos'
  const day = today()
  const empty = summarize([])
  const [{ data: fac }, { data: ops }] = await Promise.all([
    supabase.from('faculty').select('id, display_name, full_name, kind, active').order('display_name'),
    supabase.from('ops_people').select('id, name, role_title, active').order('name'),
  ])
  const people: PersonOption[] = [
    ...(ops ?? []).map((o) => ({ key: `o:${o.id}`, name: o.role_title ? `${o.name} (${o.role_title})` : o.name, group: 'operacional' as const, active: o.active })),
    ...(fac ?? []).map((f) => ({ key: `f:${f.id}`, name: f.display_name, group: 'academica' as const, active: f.active })),
  ]
  const faculty = (fac ?? []).map((f) => ({ id: f.id, name: f.display_name, active: f.active }))
  if (!cohortIds.length) return { admin: auth.role === 'admin', cohorts, cohortId: opts.cohortId ?? null, scope, modules: [], summary: empty, people, faculty }

  const { data: mods } = await supabase
    .from('modules')
    .select('id, cohort_id, number, title, position, module_days(date), module_staff(faculty_id, role, tentative)')
    .in('cohort_id', cohortIds)
    .neq('status', 'arquivado')
    .order('position')
  type M = { id: string; cohort_id: string; number: number | null; title: string; position: number; module_days: Array<{ date: string }>; module_staff: Array<{ faculty_id: string; role: string; tentative: boolean }> }
  let list = ((mods ?? []) as unknown as M[]).map((m) => {
    const dates = m.module_days.map((d) => d.date).sort()
    return { ...m, start: dates[0] ?? null, end: dates.at(-1) ?? null }
  })
  list.sort((a, b) => (a.start ?? '9999').localeCompare(b.start ?? '9999') || a.position - b.position)
  if (scope !== 'todos') list = list.filter((m) => !m.end || m.end >= day)
  if (opts.withinDays != null) list = list.filter((m) => m.start && m.start <= addDays(day, opts.withinDays!))
  if (scope === 'proximos' && opts.withinDays == null && !opts.facultyId) list = list.slice(0, 4)
  const ids = list.map((m) => m.id)
  const [{ data: sf }, { data: lrows }, { data: contacts }] = ids.length
    ? await Promise.all([
        supabase.from('session_faculty').select('session_id, module_id, faculty_id, role, tentative').in('module_id', ids),
        supabase.from('module_faculty_logistics').select(LCOLS).in('module_id', ids).returns<LRow[]>(),
        supabase.from('faculty_contacts').select('faculty_id, email, phone, city, notes'),
      ])
    : [{ data: [] }, { data: [] as LRow[] }, { data: [] }]
  // Localizador, reserva e comprovantes: tabela só do Admin (a RLS devolve vazio para a coordenação; nem pedimos).
  const restricted = new Map<string, RRow>()
  if (auth.role === 'admin' && lrows?.length) {
    const { data: rx } = await supabase
      .from('module_faculty_logistics_restricted')
      .select('id, travel_locator, travel_receipt_url, lodging_locator, lodging_receipt_url')
      .in('id', lrows.map((l) => l.id))
      .returns<RRow[]>()
    for (const r of rx ?? []) restricted.set(r.id, r)
  }
  // Agenda individual: atividades do professor (data, período, título, tipo, "a confirmar").
  const sessionInfo = new Map<string, { date: string | null; period: DayPeriod; startsAt: string | null; title: string; type: ActivityType; position: number }>()
  if (opts.facultyId) {
    const mine = (sf ?? []).filter((x) => x.faculty_id === opts.facultyId).map((x) => x.session_id)
    if (mine.length) {
      const { data: ss } = await supabase.from('module_sessions').select('id, day_id, period, starts_at, title, activity_type, position').in('id', mine)
      const dayIds = [...new Set((ss ?? []).map((x) => x.day_id))]
      const { data: days } = dayIds.length ? await supabase.from('module_days').select('id, date').in('id', dayIds) : { data: [] }
      const dayDate = new Map((days ?? []).map((x) => [x.id, x.date]))
      for (const x of ss ?? [])
        sessionInfo.set(x.id, { date: dayDate.get(x.day_id) ?? null, period: x.period, startsAt: x.starts_at, title: x.title, type: x.activity_type, position: x.position })
    }
  }
  const PERIOD_ORDER: Record<DayPeriod, number> = { manha: 0, dia_todo: 1, tarde: 2, noite: 3 }
  const facById = new Map((fac ?? []).map((f) => [f.id, f]))
  const contactBy = new Map((contacts ?? []).map((c) => [c.faculty_id, { email: c.email, phone: c.phone, city: c.city, notes: c.notes }]))
  const cohortName = new Map(cohorts.map((c) => [c.id, c.name]))

  const modules: ModuleLogistics[] = list.map((m) => {
    const sessions = (sf ?? []).filter((x) => x.module_id === m.id)
    const logs = (lrows ?? []).filter((x) => x.module_id === m.id)
    const ids2 = moduleTeachers(
      m.module_staff.map((s) => s.faculty_id),
      sessions.map((s) => s.faculty_id),
      logs.map((l) => l.faculty_id),
    ).filter((fid) => !opts.facultyId || fid === opts.facultyId)
    const rows: TeacherRow[] = ids2
      .map((fid) => {
        const f = facById.get(fid)
        const staff = m.module_staff.find((s) => s.faculty_id === fid)
        const l = logs.find((x) => x.faculty_id === fid)
        return {
          facultyId: fid,
          name: f?.display_name ?? 'Docente',
          fullName: f?.full_name ?? '',
          kind: f?.kind ?? 'docente',
          inStaff: staff ? (STAFF_LABEL[staff.role] ?? staff.role) : null,
          inSessions: sessions.filter((s) => s.faculty_id === fid).length,
          contact: contactBy.get(fid) ?? null,
          logistics: l ? toLogistics(l, restricted.get(l.id)) : DEFAULT_LOGISTICS(m.id, fid),
          tentative: { staff: Boolean(staff?.tentative), sessions: sessions.filter((s) => s.faculty_id === fid && s.tentative).length },
          activities: opts.facultyId
            ? sessions
                .filter((s) => s.faculty_id === fid && sessionInfo.has(s.session_id))
                .map((s) => {
                  const i = sessionInfo.get(s.session_id)!
                  return { date: i.date, period: i.period, startsAt: i.startsAt, title: i.title, type: i.type, role: s.role, tentative: s.tentative, position: i.position }
                })
                .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || PERIOD_ORDER[a.period] - PERIOD_ORDER[b.period] || (a.startsAt ?? '').localeCompare(b.startsAt ?? '') || a.position - b.position)
                .map(({ position: _p, ...a }) => a)
            : [],
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    return {
      id: m.id,
      cohortId: m.cohort_id,
      cohortName: cohortName.get(m.cohort_id) ?? '',
      label: m.number ? `Módulo ${String(m.number).padStart(2, '0')}` : m.title,
      title: m.title,
      start: m.start,
      end: m.end,
      rows,
      summary: summarize(rows.map((r) => r.logistics)),
    }
  })
  const visible = opts.facultyId ? modules.filter((m) => m.rows.length) : modules
  return {
    admin: auth.role === 'admin',
    cohorts,
    cohortId: opts.cohortId ?? null,
    scope,
    modules: visible,
    summary: summarize(visible.flatMap((m) => m.rows.map((r) => r.logistics))),
    people,
    faculty,
  }
}
