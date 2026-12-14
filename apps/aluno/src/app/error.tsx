'use client'

// Falha inesperada ao montar uma página (ex.: banco momentaneamente indisponível). Sem detalhes técnicos na tela:
// o identificador (digest) liga esta ocorrência ao log do servidor.
export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6" data-erro-pagina>
      <p className="num text-6xl font-light text-signal">!</p>
      <h1 className="mt-4 text-2xl font-light">Não foi possível carregar esta página agora.</h1>
      <p className="mt-3 text-sm text-muted">
        Pode ser uma instabilidade momentânea. Aguarde alguns segundos e tente de novo.
      </p>
      <button type="button" onClick={() => retry()} className="mt-6 self-start text-sm font-semibold underline">
        Tentar de novo
      </button>
      {error.digest && <p className="mt-8 text-xs text-muted">Código para o suporte: {error.digest}</p>}
    </main>
  )
}
