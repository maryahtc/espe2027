'use server'

import { createSupabaseEmailLinkClient } from '@portal/db/email-links'
import { createSupabaseServerClient } from '@portal/db/server'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { clearSimulation, getSimulation, updateSimulation } from '@/lib/simulation/session'
import { AuthUnavailableError, loadAuth, nextStep, requireSignedIn, safeNext } from './session'

export type FormState = { erro?: string; aviso?: string; email?: string } | undefined

const PASSWORD_RULE = 'Use pelo menos 10 caracteres, com letras e números.'

function text(formData: FormData, key: string) {
  const v = formData.get(key)
  return typeof v === 'string' ? v.trim() : ''
}

function validPassword(p: string) {
  return p.length >= 10 && /[a-zA-Z]/.test(p) && /\d/.test(p)
}

async function client() {
  const supabase = await createSupabaseServerClient()
  if (!supabase) throw new Error('Supabase não configurado.')
  return supabase
}

/** Depois de um passo concluído, lê a sessão atualizada e segue para o próximo (termo → destino). */
async function continueTo(next: unknown): Promise<FormState> {
  let auth: Awaited<ReturnType<typeof loadAuth>>
  try {
    auth = await loadAuth()
  } catch (e) {
    if (e instanceof AuthUnavailableError) return { erro: UNAVAILABLE }
    throw e
  }
  if (!auth || auth === 'previa') redirect('/entrar')
  redirect(nextStep(auth, next))
}

const UNAVAILABLE = 'Sua senha foi aceita, mas o portal não conseguiu carregar seu perfil agora. Aguarde alguns segundos e tente de novo.'

export async function signIn(_: FormState, formData: FormData): Promise<FormState> {
  const email = text(formData, 'email').toLowerCase()
  const password = typeof formData.get('senha') === 'string' ? (formData.get('senha') as string) : ''
  if (!email || !password) return { erro: 'Informe e-mail e senha.', email }
  const supabase = await client()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) {
    if (error.status === 429) return { erro: 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.' }
    // Erro que não é credencial errada (ex.: configuração do Auth) fica no log do servidor, sem dados pessoais.
    if (error.code !== 'invalid_credentials') console.error('[entrar]', error.status, error.code)
    // Mensagem única: não revela se o e-mail existe.
    return { erro: 'E-mail ou senha incorretos.', email }
  }
  const r = await continueTo(formData.get('next'))
  return r && { ...r, email }
}

export async function signOut(): Promise<never> {
  await clearSimulation() // sair da conta também descarta qualquer simulação
  const supabase = await createSupabaseServerClient()
  await supabase?.auth.signOut({ scope: 'local' })
  redirect('/entrar?saiu=1')
}

export async function requestPasswordReset(_: FormState, formData: FormData): Promise<FormState> {
  const email = text(formData, 'email').toLowerCase()
  if (!email.includes('@')) return { erro: 'Informe um e-mail válido.', email }
  // Link no formato do fragmento (abre em qualquer aparelho), não PKCE — ver createSupabaseEmailLinkClient.
  const supabase = createSupabaseEmailLinkClient() ?? (await client())
  const origin = (await headers()).get('origin')
  const { error } = await supabase.auth.resetPasswordForEmail(email, origin ? { redirectTo: `${origin}/auth/retorno` } : undefined)
  if (error?.status === 429) return { erro: 'Muitos pedidos seguidos. Aguarde alguns minutos e tente de novo.' }
  // Mesma resposta exista ou não a conta.
  return { aviso: 'Se houver uma conta com este e-mail, enviamos um link para criar uma nova senha. Confira também o spam.' }
}

/**
 * Link do e-mail (convite ou recuperação). A confirmação exige um clique na página — assim, leitores de
 * e-mail que abrem links automaticamente não consomem o link de uso único.
 */
export async function confirmEmailLink(_: FormState, formData: FormData): Promise<FormState> {
  const tokenHash = text(formData, 'token_hash')
  const type = text(formData, 'type')
  if (!tokenHash || (type !== 'invite' && type !== 'recovery')) return { erro: 'Link inválido.' }
  const supabase = await client()
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
  if (error) return { erro: 'Este link expirou ou já foi usado. Peça um novo.' }
  redirect(type === 'invite' ? '/definir-senha?motivo=convite' : '/definir-senha?motivo=recuperacao')
}

/**
 * Links no formato padrão do Supabase (plano gratuito sem SMTP próprio): a sessão chega no fragmento do
 * endereço (#access_token=…), que só o navegador lê. A tela /auth/retorno entrega os tokens aqui, e o
 * servidor valida com o Auth antes de gravar os cookies.
 */
export async function establishSessionFromLink(_: FormState, formData: FormData): Promise<FormState> {
  // Formato PKCE (?code=…): links de recuperação pedidos antes desta correção. Só funciona no mesmo navegador
  // em que o link foi pedido (o verificador fica num cookie). PKCE só sai do "Esqueci minha senha" → recuperação.
  const code = text(formData, 'code')
  if (code) {
    const supabase = await client()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (error) return { erro: 'Este link expirou ou foi aberto em outro aparelho ou navegador. Peça um novo link.' }
    redirect('/definir-senha?motivo=recuperacao')
  }
  const accessToken = text(formData, 'access_token')
  const refreshToken = text(formData, 'refresh_token')
  const type = text(formData, 'type')
  if (!accessToken || !refreshToken) return { erro: 'Link inválido.' }
  const supabase = await client()
  const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
  if (error) return { erro: 'Este link expirou ou já foi usado. Peça um novo.' }
  if (type === 'invite') redirect('/definir-senha?motivo=convite')
  if (type === 'recovery') redirect('/definir-senha?motivo=recuperacao')
  return continueTo(null)
}

export async function setPassword(_: FormState, formData: FormData): Promise<FormState> {
  await requireSignedIn()
  const password = typeof formData.get('senha') === 'string' ? (formData.get('senha') as string) : ''
  const confirm = typeof formData.get('confirmacao') === 'string' ? (formData.get('confirmacao') as string) : ''
  if (await getSimulation()) return { erro: 'Simulação: a senha da conta não muda. Nada foi salvo.' }
  if (!validPassword(password)) return { erro: PASSWORD_RULE }
  if (password !== confirm) return { erro: 'As duas senhas não são iguais.' }
  const supabase = await client()
  const { error } = await supabase.auth.updateUser({ password })
  if (error) {
    if (error.code === 'same_password') return { erro: 'A nova senha precisa ser diferente da atual.' }
    if (error.code === 'weak_password') return { erro: `Senha fraca. ${PASSWORD_RULE}` }
    return { erro: 'Não foi possível salvar a senha. Tente de novo.' }
  }
  return continueTo(formData.get('next'))
}

export async function acceptTerms(_: FormState, formData: FormData): Promise<FormState> {
  const auth = await requireSignedIn()
  if (formData.get('aceito') !== 'sim') return { erro: 'Para continuar, marque que leu e aceita o termo.' }
  const supabase = await client()
  const sim = await getSimulation()
  if (sim) {
    // Simulação: o aceite existe só no rascunho e some ao sair (a conta Admin não é tocada).
    const { data: current } = await supabase.rpc('current_terms_version_id')
    if (!current || text(formData, 'versao') !== current) {
      return { erro: 'O termo foi atualizado enquanto você lia. Recarregue a página para ver a versão vigente.' }
    }
    await updateSimulation(sim, (st) => {
      st.terms = { versionId: current, at: new Date().toISOString() }
    })
    redirect(safeNext(formData.get('next')) ?? '/')
  }
  const { error } = await supabase
    .from('terms_acceptances')
    .insert({ user_id: auth.userId, terms_version_id: text(formData, 'versao') })
  // 23505 = já aceito (ex.: clique duplo) → segue normalmente.
  if (error && error.code !== '23505') {
    return { erro: 'O termo foi atualizado enquanto você lia. Recarregue a página para ver a versão vigente.' }
  }
  return continueTo(formData.get('next'))
}
