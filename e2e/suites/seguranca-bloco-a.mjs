// Bloco A — segurança e privacidade pela API (como um navegador mal-intencionado faria): contatos de professores e da
// Equipe operacional, localizadores, reservas, comprovantes, histórico, relacionamentos (embedding do PostgREST),
// funções do banco, escrita direta e isolamento entre turmas. Aluno e coordenação de outra turma não podem obter nada.
// Banco LOCAL.
import { cohortId, one, people, rest, sql, suite, token } from '../lib.mjs'

const t = suite('Segurança do Bloco A (API)')
const json = async (r) => {
  try {
    return await r.json()
  } catch {
    return null
  }
}
const empty = (x) => Array.isArray(x) && x.length === 0
const deny = (r, body) => r.status >= 400 || empty(body)

try {
  sql("delete from cohorts where slug = 'seg-t2'")
  const T = cohortId()
  const T2 = one("insert into cohorts (name, slug, starts_on, ends_on) values ('Turma Segurança 2','seg-t2','2026-01-01','2028-07-31') returning id")
  const u = await people('seg.local', { coord2: { role: 'coordenacao', cohort: T2, cohortRole: 'coordenacao' } })
  const m1 = one(`select id from modules where cohort_id='${T}' and number=1`)
  const victor = one("select id from faculty where display_name='Victor'")
  const ops = one("insert into ops_people (name, role_title) values ('Compras Seg', 'Compras') returning id")
  sql(`insert into ops_people_contacts (person_id, email, phone) values ('${ops}', 'compras@seg.local', '+55 11 90000-2222')`)
  sql(`insert into faculty_contacts (faculty_id, email, phone, city) values ('${victor}', 'victor@seg.local', '+55 41 90000-3333', 'Curitiba') on conflict (faculty_id) do update set email=excluded.email`)
  const lid = one(
    `insert into module_faculty_logistics (module_id, faculty_id, participation, travel, lodging, lodging_name, travel_responsible_ops_id) values ('${m1}','${victor}','confirmado','comprada','reservada','Hotel Seguro','${ops}') returning id`,
  )
  sql(`insert into module_faculty_logistics_restricted (id, travel_locator, travel_receipt_url, lodging_locator, lodging_receipt_url) values ('${lid}','LOC999','https://exemplo.org/bilhete','RES777','https://exemplo.org/hotel')`)
  // Registro do histórico como o app gravaria (gatilho com autor): a coordenação da turma não pode alcançá-lo.
  sql(`update module_faculty_logistics_restricted set travel_locator = 'LOC999' where id = '${lid}'`)
  const task = one(`insert into admin_tasks (title, cohort_id, category, responsible_ops_id) values ('Tarefa segura', '${T}', 'materiais', '${ops}') returning id`)
  const SECRET_RX = /LOC999|RES777|seg\.local|90000-2222|90000-3333|exemplo\.org/

  for (const [who, email] of [
    ['Aluno', 'aluno@seg.local'],
    ['Coordenação de outra turma', 'coord2@seg.local'],
  ]) {
    const tk = await token(email)
    const get = async (path) => {
      const r = await rest(tk, 'GET', path)
      return { r, body: await json(r) }
    }
    // Leitura direta
    for (const table of ['faculty_contacts', 'ops_people_contacts', 'module_faculty_logistics', 'module_faculty_logistics_restricted']) {
      const { r, body } = await get(`${table}?select=*`)
      t.check(`${who}: não lê ${table}`, deny(r, body), body)
    }
    const tasks = await get(`admin_tasks?id=eq.${task}&select=*`)
    t.check(`${who}: não lê a pendência da turma 1`, deny(tasks.r, tasks.body), tasks.body)
    // Relacionamentos (embedding)
    const e1 = await get(`faculty?id=eq.${victor}&select=id,faculty_contacts(*),module_faculty_logistics(*)`)
    t.check(`${who}: embedding a partir de "faculty" não traz contato nem logística`, !SECRET_RX.test(JSON.stringify(e1.body ?? '')), e1.body)
    const e2 = await get(`modules?id=eq.${m1}&select=id,module_faculty_logistics(*,module_faculty_logistics_restricted(*))`)
    t.check(`${who}: embedding a partir de "modules" não traz logística`, !SECRET_RX.test(JSON.stringify(e2.body ?? '')), e2.body)
    const e3 = await get(`admin_tasks?select=*,ops_people(*)`)
    t.check(`${who}: embedding pendência → equipe operacional não traz nada da turma 1`, !JSON.stringify(e3.body ?? '').includes('Tarefa segura'), e3.body)
    // Histórico
    const h = await get('change_log?table_name=in.(faculty_contacts,ops_people_contacts,module_faculty_logistics,admin_tasks,ops_people)&select=*')
    t.check(`${who}: histórico não expõe contatos, localizadores nem pendências`, !SECRET_RX.test(JSON.stringify(h.body ?? '')) && !JSON.stringify(h.body ?? '').includes('Tarefa segura'), h.body)
    // Funções do banco
    const f1 = await json(await rest(tk, 'POST', 'rpc/faculty_contact_readable', { p_faculty_id: victor }))
    const f2 = await json(await rest(tk, 'POST', 'rpc/module_logistics_readable', { p_module_id: m1 }))
    t.check(`${who}: funções de permissão respondem "não" (e só sim/não)`, f1 === false && f2 === false, { f1, f2 })
    // Escrita direta
    await rest(tk, 'PATCH', `module_faculty_logistics?id=eq.${lid}`, { travel: 'cancelada' })
    await rest(tk, 'PATCH', `module_faculty_logistics_restricted?id=eq.${lid}`, { travel_locator: 'HACK' })
    await rest(tk, 'POST', 'rpc/save_module_logistics', { p_row: { module_id: m1, faculty_id: victor, travel: 'cancelada' }, p_restricted: { travel_locator: 'HACK' } })
    await rest(tk, 'POST', 'rpc/logistics_bulk_apply', { p_faculty_id: victor, p_module_ids: [m1], p_participation: 'recusado', p_travel: null, p_lodging: null, p_overwrite: true, p_expected: 1 })
    await rest(tk, 'POST', 'faculty_contacts', { faculty_id: victor, email: 'hack@x.y' })
    await rest(tk, 'PATCH', `ops_people_contacts?person_id=eq.${ops}`, { email: 'hack@x.y' })
    await rest(tk, 'DELETE', `admin_tasks?id=eq.${task}`)
    t.check(
      `${who}: nenhuma escrita direta passa (logística, dados restritos, funções de gravação e de lote, contatos, exclusão de pendência)`,
      one(`select travel_locator from module_faculty_logistics_restricted where id='${lid}'`) === 'LOC999' &&
        one(`select participation||'|'||travel from module_faculty_logistics where id='${lid}'`) === 'confirmado|comprada' &&
        one(`select email from faculty_contacts where faculty_id='${victor}'`) === 'victor@seg.local' &&
        one(`select email from ops_people_contacts where person_id='${ops}'`) === 'compras@seg.local' &&
        one(`select count(*) from admin_tasks where id='${task}'`) === '1',
    )
  }

  // Coordenação da própria turma: consulta logística (situações, hotel, responsáveis) e contato do professor, mas nunca
  // localizador, reserva ou comprovantes (por tabela, embedding, histórico ou função), contatos da Equipe operacional
  // nem o histórico de contatos.
  const tkCo = await token('coord@seg.local')
  const coLog = await json(await rest(tkCo, 'GET', `module_faculty_logistics?id=eq.${lid}&select=travel,lodging_name`))
  t.check('Coordenação da turma consulta situações e hotel da própria turma', Array.isArray(coLog) && coLog[0]?.travel === 'comprada' && coLog[0]?.lodging_name === 'Hotel Seguro', coLog)
  const RESTRICTED_RX = /LOC999|RES777|exemplo\.org/
  const coDirect = await json(await rest(tkCo, 'GET', 'module_faculty_logistics_restricted?select=*'))
  t.check('Coordenação da turma não lê localizador, reserva nem comprovantes (tabela)', empty(coDirect), coDirect)
  const coEmb = await json(await rest(tkCo, 'GET', `module_faculty_logistics?id=eq.${lid}&select=*,module_faculty_logistics_restricted(*)`))
  t.check('…nem por relacionamento (embedding)', !RESTRICTED_RX.test(JSON.stringify(coEmb ?? '')), coEmb)
  const coEmb2 = await json(await rest(tkCo, 'GET', `modules?id=eq.${m1}&select=id,module_faculty_logistics(*,module_faculty_logistics_restricted(*))`))
  t.check('…nem pelo módulo (embedding em dois níveis)', !RESTRICTED_RX.test(JSON.stringify(coEmb2 ?? '')), coEmb2)
  const coH = await json(await rest(tkCo, 'GET', 'change_log?select=table_name,changes'))
  t.check('…nem pelo histórico de alterações', !RESTRICTED_RX.test(JSON.stringify(coH ?? '')) && !JSON.stringify(coH ?? '').includes('module_faculty_logistics_restricted'), coH)
  const coPlan = await rest(tkCo, 'POST', 'rpc/logistics_bulk_plan', { p_faculty_id: victor, p_module_ids: [m1], p_participation: 'convidado', p_travel: null, p_lodging: null, p_overwrite: false })
  t.check('…nem pelas funções do banco (prévia em lote recusada)', coPlan.status >= 400)
  const coOps = await json(await rest(tkCo, 'GET', 'ops_people_contacts?select=*'))
  t.check('Coordenação da turma não lê contatos da Equipe operacional', empty(coOps), coOps)
  const coHist = await json(await rest(tkCo, 'GET', 'change_log?table_name=in.(faculty_contacts,ops_people_contacts,ops_people)&select=*'))
  t.check('Coordenação da turma não lê o histórico de contatos', empty(coHist), coHist)
  void u
} catch (e) {
  t.fail(e)
} finally {
  t.finish()
}
