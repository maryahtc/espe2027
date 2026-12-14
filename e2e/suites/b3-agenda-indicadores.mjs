// Bloco A · B3 — agenda individual com as atividades do professor, marcações "a confirmar" da programação acadêmica,
// lista consolidada de confirmações pendentes, indicadores de confirmados × aguardando no painel, materiais com falta e
// equipamentos pendentes (com "informação não disponível" quando não há dado). Só leitura da programação. Banco LOCAL.
import { cohortId, go, launch, login, noScroll, one, people, sql, suite } from '../lib.mjs'

const t = suite('B3: agenda e indicadores')
let browser

try {
  const T = cohortId()
  await people('b3.local')
  const victor = one("select id from faculty where display_name='Victor'")
  const m1 = one(`select id from modules where cohort_id='${T}' and number=1`)
  // Fixture local: uma atividade do Victor no módulo 1 marcada "a confirmar" na programação.
  const tentSession = one(`select session_id from session_faculty where faculty_id='${victor}' and module_id='${m1}' order by session_id limit 1`)
  sql(`update session_faculty set tentative = true where session_id='${tentSession}' and faculty_id='${victor}'`)
  const sessions = Number(one(`select count(*) from session_faculty sf join modules m on m.id = sf.module_id where sf.faculty_id='${victor}' and m.cohort_id='${T}' and m.status <> 'arquivado'`))
  const academicBefore = one("select md5(string_agg(r::text,'' order by r::text)) from session_faculty r")

  browser = await launch()
  const ad = await login(browser, 'admin@b3.local', { phone: false })

  // ── Agenda individual: atividades ──
  await go(ad, `/admin/professores/${victor}`)
  const acts = ad.locator('[data-atividade]')
  t.check('Agenda lista todas as atividades do professor nos módulos', (await acts.count()) === sessions, `${await acts.count()} × ${sessions}`)
  const first = await ad.locator(`[data-modulo-logistica="${m1}"] [data-atividade]`).first().innerText()
  t.check('Cada atividade mostra dia, período/horário, título e tipo', /\d{2}\/\d{2}/.test(first) && /·/.test(first), first)
  t.check('Atividade marcada "a confirmar" na programação aparece como tal', (await ad.locator(`[data-modulo-logistica="${m1}"] [data-atividade][data-a-confirmar="1"]`).count()) === 1)
  t.check('Linha do módulo mostra o aviso "A confirmar na programação"', /A confirmar na programação/.test(await ad.locator(`[data-modulo-logistica="${m1}"] [data-a-confirmar-programacao]`).innerText()))

  // ── Lista consolidada ──
  t.check('Quadro tem o link para "Confirmações pendentes"', (await go(ad, '/admin/professores')) === 200 && (await ad.locator('[data-link-confirmacoes]').count()) === 1)
  t.check('Confirmações pendentes abre (200)', (await go(ad, '/admin/professores/a-confirmar')) === 200)
  const vrow = ad.locator(`[data-modulo-confirmacao="${m1}"] [data-pendente="${victor}"]`)
  const reasons = await vrow.locator('[data-motivo]').evaluateAll((els) => els.map((e) => e.getAttribute('data-motivo')))
  t.check('Victor no módulo 1: a convidar + a confirmar na programação', reasons.includes('a_convidar') && reasons.includes('programacao'), reasons)
  sql(`insert into module_faculty_logistics (module_id, faculty_id, participation) values ('${m1}','${victor}','confirmado')`)
  await go(ad, '/admin/professores/a-confirmar')
  const reasons2 = await ad.locator(`[data-modulo-confirmacao="${m1}"] [data-pendente="${victor}"] [data-motivo]`).evaluateAll((els) => els.map((e) => e.getAttribute('data-motivo')))
  t.check('Confirmado continua listado só pela marcação da programação', reasons2.length === 1 && reasons2[0] === 'programacao', reasons2)

  // ── Painel: indicadores ──
  await go(ad, '/admin')
  const prof = ad.locator('[data-indicador-operacao="professores"]')
  const expConfirmed = one(`select count(*) from module_faculty_logistics l join modules m on m.id=l.module_id where m.cohort_id='${T}' and l.participation='confirmado'`)
  t.check('Painel: professores confirmados nos módulos futuros', new RegExp(`^${expConfirmed}\\s`).test((await prof.locator('[data-valor]').innerText()).trim()), await prof.innerText())
  const expTent = one(`select count(*) from (select module_id, faculty_id from session_faculty where tentative union select module_id, faculty_id from module_staff where tentative) x join modules m on m.id = x.module_id where m.cohort_id='${T}' and m.status <> 'arquivado'`)
  const det = await prof.locator('[data-detalhe]').innerText()
  t.check('Painel: aguardando confirmação e "a confirmar" na programação (mesma conta do banco)', /aguardando confirmação/.test(det) && det.includes(`${expTent} “a confirmar” na programação`), `${det} × ${expTent}`)
  t.check('Sem materiais registrados: "Informação não disponível" (não zero)', (await ad.locator('[data-indicador-operacao="materiais"] [data-indisponivel]').count()) === 1)
  t.check('Sem equipamentos registrados: "Informação não disponível"', (await ad.locator('[data-indicador-operacao="equipamentos"] [data-indisponivel]').count()) === 1)
  t.check('Nota: não é estoque e não foi conferido com a planilha', /não é controle de estoque/.test(await ad.locator('[data-nota-operacao]').innerText()))
  sql(`insert into admin_tasks (title, cohort_id, category, quantity_needed, quantity_available) values ('Brocas', '${T}', 'materiais', 10, 4), ('Fio retrator', '${T}', 'materiais', null, null), ('Resina', '${T}', 'materiais', 5, 5)`)
  sql(`insert into admin_tasks (title, cohort_id, category, status) values ('Fotopolimerizador', '${T}', 'equipamentos', 'aberta'), ('Scanner', '${T}', 'equipamentos', 'concluida')`)
  await go(ad, '/admin')
  const mat = ad.locator('[data-indicador-operacao="materiais"]')
  t.check('Materiais com falta: 1 (necessária > disponível)', (await mat.locator('[data-valor]').innerText()).trim() === '1')
  t.check('…e avisa o que está sem quantidade informada', /1 sem quantidade informada/.test(await mat.locator('[data-detalhe]').innerText()))
  t.check('Equipamentos pendentes: só os abertos', (await ad.locator('[data-indicador-operacao="equipamentos"] [data-valor]').innerText()).trim() === '1')

  // ── Acesso e programação ──
  t.check('Programação acadêmica não é alterada pelas telas', one("select md5(string_agg(r::text,'' order by r::text)) from session_faculty r") === academicBefore)
  const co = await login(browser, 'coord@b3.local', { phone: false })
  t.check('Coordenação consulta as confirmações pendentes da turma (200)', (await go(co, '/coordenacao/professores/a-confirmar')) === 200 && (await co.locator(`[data-pendente="${victor}"]`).count()) >= 1)
  t.check('Coordenação não abre a versão do Admin (404)', (await go(co, '/admin/professores/a-confirmar')) === 404)
  const al = await login(browser, 'aluno@b3.local')
  t.check('Aluno não abre (404)', (await go(al, '/coordenacao/professores/a-confirmar')) === 404 && (await go(al, '/admin/professores/a-confirmar')) === 404)
  const am = await login(browser, 'admin@b3.local')
  await go(am, `/admin/professores/${victor}`)
  t.check('Agenda com atividades em 390 px sem rolagem lateral', await noScroll(am))
  await go(am, '/admin/professores/a-confirmar')
  t.check('Confirmações pendentes em 390 px sem rolagem lateral', await noScroll(am))
  await go(am, '/admin')
  t.check('Painel em 390 px sem rolagem lateral', await noScroll(am))
} catch (e) {
  t.fail(e)
} finally {
  await browser?.close()
  t.finish()
}
