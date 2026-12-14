import { EmptyState } from '@portal/ui/empty-state'
import { PageTitle } from '@portal/ui/section'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ActionForm } from '@/components/admin/academic/ActionForm'
import { Select } from '@/components/admin/academic/ui'
import { BulkModulePicker } from '@/components/logistics/BulkModulePicker'
import { requireUser } from '@/lib/auth/session'
import { formatDayMonth, year } from '@/lib/dates'
import { applyLogisticsBulk } from '@/lib/logistics/actions'
import { type BulkPlanRow, bulkPreview, loadBulkModules, parseChoice } from '@/lib/logistics/bulk'
import { LODGING, LODGING_LABEL, PARTICIPATION, PARTICIPATION_LABEL, TRAVEL, TRAVEL_LABEL } from '@/lib/logistics/model'
import { logisticsReady } from '@/lib/logistics/schema'
import { createSupabaseServerClient } from '@portal/db/server'

export const metadata: Metadata = { title: 'Definir em vários módulos' }

type SP = Record<string, string | string[] | undefined>
const KEEP = 'Não alterar'
const ACTION_LABEL: Record<BulkPlanRow['action'], string> = {
  criar: 'Criar registro',
  atualizar: 'Sobrescrever',
  preservar: 'Preservar (já preenchido)',
  sem_mudanca: 'Sem mudança',
}

/**
 * Edição em vários módulos (só Admin): escolher módulos e situações (cada uma começa em "não alterar"), ver a prévia
 * calculada pelo banco e confirmar a quantidade. Por padrão, registros já preenchidos são preservados; sobrescrever
 * exige marcar a opção e confirmar de novo. Nada é confirmado nem dispensado sozinho.
 */
export default async function BulkLogisticsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const auth = await requireUser(['admin'])
  if (!auth) notFound()
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/.test(id) || !(await logisticsReady())) notFound()
  const db = await createSupabaseServerClient()
  if (!db) notFound()
  const { data: f } = await db.from('faculty').select('id, display_name').eq('id', id).maybeSingle()
  if (!f) notFound()
  const sp = await searchParams
  const choice = parseChoice(sp)
  const modules = await loadBulkModules(auth, id)
  const byId = new Map(modules.map((m) => [m.id, m]))
  const asked = sp.previa === '1'
  const anyField = Boolean(choice.participation || choice.travel || choice.lodging)
  const preview = asked && choice.modules.length && anyField ? await bulkPreview(id, choice) : null
  const showCohort = new Set(modules.map((m) => m.cohortName)).size > 1
  const selected = choice.modules.length ? choice.modules : modules.filter((m) => m.linked).map((m) => m.id)

  const rows = preview && 'rows' in preview ? preview.rows : []
  const toCreate = rows.filter((r) => r.action === 'criar').length
  const toOverwrite = rows.filter((r) => r.action === 'atualizar').length
  const kept = rows.filter((r) => r.action === 'preservar').length
  const same = rows.filter((r) => r.action === 'sem_mudanca').length
  const total = toCreate + toOverwrite
  const sit = (p: string | null, t: string | null, l: string | null) =>
    p && t && l ? `${PARTICIPATION_LABEL[p as keyof typeof PARTICIPATION_LABEL]} · Passagem: ${TRAVEL_LABEL[t as keyof typeof TRAVEL_LABEL]} · Hospedagem: ${LODGING_LABEL[l as keyof typeof LODGING_LABEL]}` : 'sem registro'

  return (
    <div data-lote-professor={id}>
      <Link href={`/admin/professores/${id}`} className="text-sm text-muted hover:text-ink">
        ← Agenda de {f.display_name}
      </Link>
      <div className="mt-4">
        <PageTitle
          eyebrow="Professores e logística"
          title={`Definir em vários módulos · ${f.display_name}`}
          lead="Escolha os módulos e só as situações que quer definir. Registros já preenchidos são preservados, a menos que você peça para sobrescrever. Nada é salvo antes da prévia e da sua confirmação."
        />
      </div>

      {modules.length ? (
        <form method="get" className="space-y-4" data-form-lote>
          <input type="hidden" name="previa" value="1" />
          <BulkModulePicker modules={modules} selected={selected} showCohort={showCohort} />
          <fieldset className="grid gap-3 rounded-2xl border border-rule p-4 sm:grid-cols-3" data-campos-lote>
            <legend className="px-1 text-sm font-semibold">Situações (cada uma começa em “{KEEP}”)</legend>
            <Select label="Participação" name="participacao" defaultValue={choice.participation ?? ''} options={[['', KEEP], ...PARTICIPATION.map((p) => [p, PARTICIPATION_LABEL[p]] as [string, string])]} />
            <Select label="Passagem" name="passagem" defaultValue={choice.travel ?? ''} options={[['', KEEP], ...TRAVEL.map((t) => [t, TRAVEL_LABEL[t]] as [string, string])]} />
            <Select label="Hospedagem" name="hospedagem" defaultValue={choice.lodging ?? ''} options={[['', KEEP], ...LODGING.map((t) => [t, LODGING_LABEL[t]] as [string, string])]} />
          </fieldset>
          <label className="flex min-h-10 cursor-pointer items-start gap-2 text-sm">
            <input type="checkbox" name="sobrescrever" value="1" defaultChecked={choice.overwrite} className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]" data-sobrescrever />
            <span>
              Também sobrescrever registros já preenchidos <span className="text-muted">(desmarcado = só módulos ainda sem registro; os demais ficam como estão)</span>
            </span>
          </label>
          <button type="submit" className="min-h-11 rounded-full bg-ink px-5 text-sm font-semibold text-on-ink">
            Ver prévia
          </button>
        </form>
      ) : (
        <EmptyState title="Sem módulos">Não há módulos em turmas ativas para escolher.</EmptyState>
      )}

      {asked && !choice.modules.length ? <p role="alert" className="mt-6 text-sm font-semibold text-danger">⚠ Escolha ao menos um módulo.</p> : null}
      {asked && choice.modules.length && !anyField ? <p role="alert" className="mt-6 text-sm font-semibold text-danger">⚠ Escolha ao menos uma situação para alterar (todas estão em “{KEEP}”).</p> : null}
      {preview && 'error' in preview ? <p role="alert" className="mt-6 text-sm font-semibold text-danger">⚠ {preview.error}</p> : null}

      {preview && 'rows' in preview ? (
        <section className="glass mt-8 rounded-2xl p-4 sm:p-5" data-previa-lote>
          <h2 className="text-lg font-semibold">Prévia</h2>
          <p className="mt-1 text-sm" data-resumo-previa>
            <span className="num font-semibold" data-total-alteracoes>
              {total}
            </span>{' '}
            {total === 1 ? 'alteração' : 'alterações'} · {toCreate} a criar · {toOverwrite} a sobrescrever · {kept} preservados · {same} sem mudança
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Módulo</th>
                  <th className="py-2 pr-3 font-semibold">Hoje</th>
                  <th className="py-2 pr-3 font-semibold">Depois</th>
                  <th className="py-2 font-semibold">O que acontece</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {rows.map((r) => {
                  const m = byId.get(r.moduleId)
                  const changes = r.action === 'criar' || r.action === 'atualizar'
                  return (
                    <tr key={r.moduleId} data-linha-previa={r.moduleId} data-acao={r.action}>
                      <td className="py-2 pr-3 font-semibold whitespace-nowrap">
                        {m?.label ?? 'Módulo'}
                        {m?.start ? <span className="font-normal text-muted"> · {formatDayMonth(m.start)}/{year(m.start)}</span> : null}
                      </td>
                      <td className="py-2 pr-3 text-muted">{sit(r.cur.participation, r.cur.travel, r.cur.lodging)}</td>
                      <td className={changes ? 'py-2 pr-3' : 'py-2 pr-3 text-muted'}>{changes ? sit(r.next.participation, r.next.travel, r.next.lodging) : '—'}</td>
                      <td className={changes ? 'py-2 font-semibold' : 'py-2 text-muted'}>{ACTION_LABEL[r.action]}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {toCreate ? (
            <p className="mt-3 text-xs text-muted">
              Registros novos: o que você não escolheu fica pendente (a convidar · passagem a providenciar · hospedagem a reservar). Ninguém é confirmado nem dispensado de viagem sem que você escolha.
            </p>
          ) : null}
          {total ? (
            <ActionForm action={applyLogisticsBulk} submit={`Confirmar e aplicar ${total} ${total === 1 ? 'alteração' : 'alterações'}`} variant="primary" className="mt-4">
              <input type="hidden" name="professor" value={id} />
              {choice.modules.map((m) => (
                <input key={m} type="hidden" name="m" value={m} />
              ))}
              <input type="hidden" name="participacao" value={choice.participation ?? ''} />
              <input type="hidden" name="passagem" value={choice.travel ?? ''} />
              <input type="hidden" name="hospedagem" value={choice.lodging ?? ''} />
              <input type="hidden" name="sobrescrever" value={choice.overwrite ? '1' : ''} />
              <input type="hidden" name="quantidade" value={total} />
              <input type="hidden" name="sobrescritos" value={toOverwrite} />
              <label className="flex min-h-10 cursor-pointer items-start gap-2 text-sm">
                <input type="checkbox" name="confirmo" value="1" required className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]" data-confirmo />
                <span>
                  Confirmo aplicar <b>{total}</b> {total === 1 ? 'alteração' : 'alterações'} para {f.display_name}. Tudo fica no histórico.
                </span>
              </label>
              {toOverwrite ? (
                <label className="flex min-h-10 cursor-pointer items-start gap-2 text-sm" data-confirmo-sobrescrever-label>
                  <input type="checkbox" name="confirmo_sobrescrever" value="1" required className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]" data-confirmo-sobrescrever />
                  <span className="font-semibold text-danger">
                    Confirmo sobrescrever {toOverwrite} {toOverwrite === 1 ? 'registro já preenchido' : 'registros já preenchidos'}.
                  </span>
                </label>
              ) : null}
            </ActionForm>
          ) : (
            <p className="mt-4 text-sm text-muted" data-nada-a-aplicar>
              Nada a alterar com esta escolha.{kept ? ' Os módulos escolhidos já têm registro; marque “Também sobrescrever” se quiser mudá-los.' : ''}
            </p>
          )}
        </section>
      ) : null}
    </div>
  )
}
