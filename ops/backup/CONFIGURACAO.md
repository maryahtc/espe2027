# Configuração essencial fora do banco (inventário para o cofre de senhas)

O backup diário cobre o banco (inclusive contas e histórico de migrações) e os arquivos do Storage. O que está
abaixo **não** está no banco. Registre cada item num cofre de senhas (ex.: 1Password, Bitwarden) — **nunca** neste
repositório. Revisar a cada publicação e sempre que algo mudar.

| Onde | Item | Guardar no cofre | Observação |
|---|---|---|---|
| Supabase → Project Settings | Referência do projeto, região, plano | Texto | `xzwdnanssqkrxkyntwes`, sa-east-1 (não é segredo). |
| Supabase → Database | Senha do banco | **Segredo** | Também nos segredos do repositório no GitHub. Trocar se vazar. |
| Supabase → API Keys | Chave publicável (anon) e chave `service_role`/secret | **Segredo** (service_role) | A `service_role` não deve existir em nenhum lugar público. |
| Supabase → Authentication → URL Configuration | *Site URL* e *Redirect URLs* | Texto | Necessário para login/recuperação de senha num projeto novo. |
| Supabase → Authentication → Emails / SMTP | Remetente, servidor SMTP, usuário e senha; textos dos modelos de e-mail | **Segredo** (senha) + texto | Os modelos de e-mail personalizados precisam ser copiados à mão. |
| Supabase → Authentication → Providers / Policies | Provedores ativos, confirmação de e-mail, limites | Texto | Hoje: só e-mail e senha. |
| Supabase → Storage → Settings → S3 | Chaves S3 do backup | **Segredo** | Também nos segredos do repositório no GitHub. |
| Vercel → Project → Settings → Environment Variables | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` e demais | **Segredo** quando houver | Portal do Aluno e site público. |
| Vercel → Domains / registrador | Domínios e DNS | Texto | Acesso ao registrador do domínio. |
| GitHub → Settings → Secrets and variables → Actions | Nomes dos segredos/variáveis (ver `README.md`) | Texto | Os valores já estão nas linhas acima. |
| Cofre + pendrive offline | Chave privada `age` dos backups | **Segredo** | Sem ela nenhum backup abre. Duas cópias em lugares diferentes. |
| Contas de administração | Quem é Admin no portal e no Supabase/Vercel/GitHub | Texto | Ter ao menos duas pessoas com acesso ao cofre. |
