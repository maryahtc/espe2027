'use client'

import { useRef } from 'react'
import type { BulkModule } from '@/lib/logistics/bulk'
import { formatDayMonth, year } from '@/lib/dates'

/** Lista de módulos com atalhos de seleção (todos, os da agenda do professor, nenhum). Sem JS, as caixas funcionam. */
export function BulkModulePicker({ modules, selected, showCohort }: { modules: BulkModule[]; selected: string[]; showCohort: boolean }) {
  const ref = useRef<HTMLFieldSetElement>(null)
  const set = (fn: (el: HTMLInputElement) => boolean) => {
    ref.current?.querySelectorAll<HTMLInputElement>('input[name=m]').forEach((el) => {
      el.checked = fn(el)
    })
  }
  const chosen = new Set(selected)
  return (
    <fieldset ref={ref} className="rounded-2xl border border-rule p-4" data-escolha-modulos>
      <legend className="px-1 text-sm font-semibold">Módulos</legend>
      <div className="flex flex-wrap gap-2 text-xs">
        <button type="button" className="min-h-9 rounded-full border border-rule px-3 font-semibold hover:border-ink" onClick={() => set((el) => el.dataset.agenda === '1')} data-marcar="agenda">
          Marcar os da agenda dele
        </button>
        <button type="button" className="min-h-9 rounded-full border border-rule px-3 font-semibold hover:border-ink" onClick={() => set(() => true)} data-marcar="todos">
          Marcar todos
        </button>
        <button type="button" className="min-h-9 rounded-full border border-rule px-3 font-semibold hover:border-ink" onClick={() => set(() => false)} data-marcar="nenhum">
          Limpar
        </button>
      </div>
      <ul className="mt-3 grid gap-x-6 sm:grid-cols-2">
        {modules.map((m) => (
          <li key={m.id}>
            <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="m"
                value={m.id}
                defaultChecked={chosen.has(m.id)}
                data-agenda={m.linked ? '1' : '0'}
                className="size-4 shrink-0 accent-[var(--brand)]"
              />
              <span className="min-w-0">
                <span className="font-semibold">{m.label}</span>
                <span className="text-muted">
                  {m.start ? ` · ${formatDayMonth(m.start)}/${year(m.start)}` : ' · datas a definir'}
                  {showCohort ? ` · ${m.cohortName}` : ''}
                  {m.linked ? '' : ' · fora da agenda'}
                  {m.hasRecord ? ' · já tem registro' : ''}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  )
}
