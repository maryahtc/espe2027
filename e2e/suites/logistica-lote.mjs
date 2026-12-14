// Bloco A · B1 — edição em vários módulos (só Admin): cada campo começa em "não alterar", preserva registros já
// preenchidos por padrão, sobrescrever só com confirmação específica, prévia antes de salvar, confirmação da quantidade,
// aplicação atômica (prévia desatualizada não grava nada), histórico, nada confirmado ou dispensado sozinho.
// Banco LOCAL.
import { cohortId, go, launch, login, noScroll, one, people, sql, suite } from '../lib.mjs'

const t = suite('Edição em vários módulos')
let browser
const settleAfter = async (p) => {
  await p.waitForTimeout(1200)
  await p.waitForLoadState('networkidle')
}
const academic = () =>
  one(
    "select md5(string_agg(h,'|' order by h)) from (select 'm'||md5(coalesce(string_agg(r::text,'' order by r::text),'')) h from modules r union all select 's'||md5(coalesce(string_agg(r::text,'' order by r::text),'')) from module_sessions r union all select 'sf'||md5(coalesce(string_agg(r::text,'' order by r::text),'')) from session_faculty r union all select 'ms'||md5(coalesce(string_agg(r::text,'' order by r::text),'')) from module_staff r union all select 'd'||md5(coalesce(string_agg(r::text,'' order by r::text),'')) from module_days r) x",
  )

try {
  const T = cohortId()
  await people('lote.local')
  const victor = one("select id from faculty where display_name='Victor'")
  const m = (n) => one(`select id from modules where cohort_id='${T}' and number=${n}`)
  const [m1, m2, m3] = [m(1), m(2), m(3)]
  const linked = Number(one(`select count(distinct module_id) from (select module_id from module_staff where faculty_id='${victor}' union select module_id from session_faculty where faculty_id='${victor}') x join modules mm on mm.id = x.module_id where mm.cohort_id='${T}'`))
  // Registro já preenchido no módulo 1 (confirmado, passagem comprada): não pode ser tocado sem pedido explícito.
  sql(`insert into module_faculty_logistics (module_id, faculty_id, participation, travel, lodging) values ('${m1}','${victor}','confirmado','comprada','reservada')`)
  const ACAD = academic()
  const logBefore = one("select coalesce(max(id),0) from change_log")
  const adminId = one("select id from auth.users where email='admin@lote.local'")

  browser = await launch()
  const ad = await login(browser, 'admin@lote.local', { phone: false })
  await go(ad, `/admin/professores/${victor}`)
  t.check('Agenda tem o atalho "Definir em vários módulos"', (await ad.locator('[data-link-lote]').count()) === 1)
  t.check('Tela abre (200)', (await go(ad, `/admin/professores/${victor}/varios-modulos`)) === 200)
  const f = ad.locator('[data-form-lote]')
  const selects = await f.locator('[data-campos-lote] select').evaluateAll((els) => els.map((e) => e.value))
  t.check('Cada campo começa em "não alterar" e sobrescrever começa desmarcado', selects.length === 3 && selects.every((v) => v === '') && !(await f.locator('[data-sobrescrever]').isChecked()), selects)

  // ── Todos em "não alterar": recusado ──
  await f.locator('button[type=submit]').click()
  await ad.waitForLoadState('networkidle')
  t.check('Sem nenhuma situação escolhida: aviso e nenhuma prévia', /ao menos uma situação/.test(await ad.locator('main').innerText()) && (await ad.locator('[data-previa-lote]').count()) === 0)

  // ── Padrão: passagem "não precisa" nos módulos da agenda, preservando o módulo 1 ──
  await ad.locator('[data-marcar="agenda"]').click()
  const checked = await f.locator('input[name=m]:checked').count()
  t.check('"Marcar os da agenda" seleciona os módulos em que ele está', checked === linked, `${checked} × ${linked}`)
  await f.locator('select[name=passagem]').selectOption('nao_precisa')
  await f.locator('button[type=submit]').click()
  await ad.waitForLoadState('networkidle')
  const prev = ad.locator('[data-previa-lote]')
  t.check('Prévia: módulo já preenchido aparece como "preservar"', (await prev.locator(`[data-linha-previa="${m1}"]`).getAttribute('data-acao')) === 'preservar')
  const total = Number(await prev.locator('[data-total-alteracoes]').innerText())
  t.check('Prévia conta só os módulos sem registro', total === linked - 1, `${total}`)
  t.check('Botão confirma a quantidade exata', new RegExp(`Confirmar e aplicar ${total} alteraç`).test(await prev.locator('button[type=submit]').innerText()))
  t.check('Nada é gravado só por ver a prévia', one(`select count(*) from module_faculty_logistics where faculty_id='${victor}'`) === '1')
  await prev.locator('button[type=submit]').click()
  await ad.waitForTimeout(800)
  t.check('Sem marcar a confirmação, nada é aplicado', one(`select count(*) from module_faculty_logistics where faculty_id='${victor}'`) === '1')
  await prev.locator('[data-confirmo]').check()
  await prev.locator('button[type=submit]').click()
  await ad.waitForURL((u) => u.href.includes('lote='), { timeout: 20000 })
  await ad.waitForLoadState('networkidle')
  t.check('Aplicado: volta à agenda com o aviso da quantidade', new RegExp(`${total} registros? atualizados?`).test(await ad.locator('[data-aviso-lote]').innerText()))
  t.check('Criados com passagem "não precisa" e o resto pendente (ninguém confirmado nem hospedagem dispensada)',
    one(`select count(*) from module_faculty_logistics where faculty_id='${victor}' and module_id<>'${m1}' and travel='nao_precisa' and participation='a_convidar' and lodging='a_reservar'`) === String(total))
  t.check('Registro já preenchido ficou intacto', one(`select participation||'|'||travel||'|'||lodging from module_faculty_logistics where module_id='${m1}' and faculty_id='${victor}'`) === 'confirmado|comprada|reservada')
  t.check('Histórico: uma entrada por registro criado, todas com o Admin como autor',
    one(`select count(*) from change_log where id > ${logBefore} and table_name='module_faculty_logistics' and action='insert' and actor='${adminId}'`) === String(total) &&
      one(`select count(*) from change_log where id > ${logBefore} and (actor is distinct from '${adminId}')`) === '0')

  // ── Sobrescrever: exige a confirmação específica ──
  const q = new URLSearchParams([['previa', '1'], ['m', m1], ['m', m2], ['participacao', 'convidado'], ['sobrescrever', '1']])
  await go(ad, `/admin/professores/${victor}/varios-modulos?${q}`)
  const prev2 = ad.locator('[data-previa-lote]')
  t.check('Com "sobrescrever": prévia mostra os dois registros a sobrescrever e pede a confirmação extra',
    (await prev2.locator(`[data-linha-previa="${m1}"]`).getAttribute('data-acao')) === 'atualizar' && (await prev2.locator('[data-confirmo-sobrescrever]').count()) === 1 && (await prev2.locator('[data-total-alteracoes]').innerText()) === '2')
  await prev2.locator('[data-confirmo]').check()
  await prev2.locator('button[type=submit]').click()
  await ad.waitForTimeout(800)
  t.check('Sem a confirmação de sobrescrever, nada muda', one(`select participation from module_faculty_logistics where module_id='${m1}' and faculty_id='${victor}'`) === 'confirmado')
  await prev2.locator('[data-confirmo-sobrescrever]').check()
  await prev2.locator('button[type=submit]').click()
  await ad.waitForURL((u) => u.href.includes('lote=2'), { timeout: 20000 })
  t.check('Sobrescrito só o campo escolhido (passagem e hospedagem mantidas)', one(`select participation||'|'||travel||'|'||lodging from module_faculty_logistics where module_id='${m1}' and faculty_id='${victor}'`) === 'convidado|comprada|reservada')

  // ── Prévia desatualizada: atômico, nada gravado ──
  // Prévia: hospedagem "não precisa" sobrescrevendo os módulos 2 e 3. Depois dela, outra pessoa muda o módulo 3; a
  // quantidade confirmada deixa de bater e a aplicação inteira é recusada (nem o módulo 2 é gravado).
  const q3 = new URLSearchParams([['previa', '1'], ['m', m2], ['m', m3], ['hospedagem', 'nao_precisa'], ['sobrescrever', '1']])
  sql(`insert into module_faculty_logistics (module_id, faculty_id) values ('${m3}','${victor}') on conflict (module_id, faculty_id) do update set lodging = 'a_reservar'`)
  await go(ad, `/admin/professores/${victor}/varios-modulos?${q3}`)
  const prev3 = ad.locator('[data-previa-lote]')
  t.check('Prévia com 2 alterações', (await prev3.locator('[data-total-alteracoes]').innerText()) === '2')
  sql(`update module_faculty_logistics set lodging = 'nao_precisa' where module_id='${m3}' and faculty_id='${victor}'`)
  const mid = one(`select md5(string_agg(l::text,'' order by l.id)) from module_faculty_logistics l where faculty_id='${victor}'`)
  await prev3.locator('[data-confirmo]').check()
  await prev3.locator('[data-confirmo-sobrescrever]').check()
  await prev3.locator('button[type=submit]').click()
  await ad.waitForTimeout(1500)
  t.check('Prévia desatualizada: recusa com aviso e não grava nada (operação atômica)',
    /mudou desde a prévia/.test(await prev3.locator('[role=alert]').innerText()) &&
      one(`select md5(string_agg(l::text,'' order by l.id)) from module_faculty_logistics l where faculty_id='${victor}'`) === mid &&
      one(`select lodging from module_faculty_logistics where module_id='${m2}' and faculty_id='${victor}'`) === 'a_reservar')

  // ── Programação acadêmica e acesso ──
  t.check('Programação acadêmica intacta', academic() === ACAD)
  const co = await login(browser, 'coord@lote.local', { phone: false })
  t.check('Coordenação não abre a edição em lote (404)', (await go(co, `/admin/professores/${victor}/varios-modulos`)) === 404)
  const am = await login(browser, 'admin@lote.local')
  await go(am, `/admin/professores/${victor}/varios-modulos?${q}`)
  t.check('Edição em lote em 390 px sem rolagem lateral', await noScroll(am))
} catch (e) {
  t.fail(e)
} finally {
  await browser?.close()
  t.finish()
}
