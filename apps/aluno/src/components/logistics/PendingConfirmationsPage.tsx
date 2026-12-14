import { EmptyState } from '@portal/ui/empty-state'
import { PageTitle } from '@portal/ui/section'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { AuthState } from '@/lib/auth/session'
import { formatDayMonth, year } from '@/lib/dates'
import { loadPendingConfirmations, type PendingReason } from '@/lib/logistics/confirmations'
import { logisticsReady } from '@/lib/logistics/schema'

const REASON: Record<PendingReason, string> = {
  a_convidar: 'Participação: a convidar',
  convidado: 'Participação: convidado, sem resposta',
  programacao: 'A confirmar na programação',
}
const d = (v: string | null) => (v ? `${formatDayMonth(v)}/${year(v)}` : null)

/** Confirmações pendentes nos módulos futuros (Admin: todas as turmas; coordenação: a própria turma, só consulta). */
export async function PendingConfirmationsPage({ auth, back, eyebrow }: { auth: AuthState; back: string; eyebrow: string }) {
  if (!(await logisticsReady())) notFound()
  const data = await loadPendingConfirmations(auth)
  if (!data) notFound()
  const admin = auth.role === 'admin'
  return (
    <div data-confirmacoes-pendentes>
      <Link href={back} className="text-sm text-muted hover:text-ink">
        ← Professores e logística
      </Link>
      <div className="mt-4">
        <PageTitle
          eyebrow={eyebrow}
          title="Confirmações pendentes"
          lead="Módulos futuros: quem ainda não confirmou a participação e quem está marcado “a confirmar” na programação acadêmica. A programação só é alterada no editor do módulo."
        />
      </div>
      <p className="flex flex-wrap gap-2 text-sm" data-contagens-confirmacao>
        <span className="glass inline-flex min-h-10 items-center gap-1.5 rounded-full px-4" data-contagem="participacao">
          <span className="num font-semibold">{data.counts.participation}</span> <span className="text-muted">sem confirmação de participação</span>
        </span>
        <span className="glass inline-flex min-h-10 items-center gap-1.5 rounded-full px-4" data-contagem="programacao">
          <span className="num font-semibold">{data.counts.academic}</span> <span className="text-muted">a confirmar na programação</span>
        </span>
      </p>
      {data.modules.length ? (
        <div className="mt-6 space-y-4">
          {data.modules.map((m) => (
            <section key={m.id} className="glass rounded-2xl p-4 sm:p-5" data-modulo-confirmacao={m.id}>
              <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 className="text-lg font-semibold">
                  {m.label}
                  {m.title && !/^Módulo \d+$/.test(m.title) ? <span className="font-normal text-muted"> · {m.title}</span> : null}
                </h2>
                <span className="num text-sm text-muted">
                  {m.start ? `${d(m.start)}${m.end && m.end !== m.start ? ` a ${d(m.end)}` : ''}` : 'datas a definir'}
                  {data.board.cohorts.length > 1 ? ` · ${m.cohortName}` : ''}
                </span>
              </header>
              <ul className="mt-2 divide-y divide-rule">
                {m.rows.map(({ row, reasons }) => (
                  <li key={row.facultyId} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3" data-pendente={row.facultyId}>
                    <span className="min-w-0 text-[15px] font-semibold break-words">
                      {admin ? (
                        <Link href={`/admin/professores/${row.facultyId}`} className="hover:underline">
                          {row.name}
                        </Link>
                      ) : (
                        row.name
                      )}
                    </span>
                    <span className="flex flex-wrap gap-1.5">
                      {reasons.map((r) => (
                        <span key={r} className="rounded-full border border-rule-strong px-2.5 py-0.5 text-[11px] font-semibold" data-motivo={r}>
                          {REASON[r]}
                          {r === 'programacao' && row.tentative.sessions ? ` · ${row.tentative.sessions} ${row.tentative.sessions === 1 ? 'atividade' : 'atividades'}` : ''}
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="mt-6">
          <EmptyState title="Nenhuma confirmação pendente">Todos os professores dos módulos futuros confirmaram e não há marcações “a confirmar” na programação.</EmptyState>
        </div>
      )}
    </div>
  )
}
