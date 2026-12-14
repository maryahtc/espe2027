# Backup e recuperação (Portal Conexo)

O projeto está no plano **Free** do Supabase, que **não tem backup automático** e **pausa o banco por inatividade**
(em 14/12/2026 o projeto estava hibernado). A rotina diária abaixo faz um backup lógico completo do banco, copia os
arquivos do Storage, **prova que o backup restaura** num ambiente isolado e guarda o pacote **cifrado**.

> **O repositório é público.** Logs das execuções do GitHub Actions são públicos e artefatos podem ser baixados por
> qualquer pessoa com conta no GitHub. Por isso o pacote só sai do runner cifrado com `age` (a chave privada nunca
> entra no GitHub) e os logs só mostram contagens e hashes. Tornar o repositório privado é recomendável (decisão da
> Maryah; não muda nada nesta rotina).

## Arquivos

| Arquivo | O que faz |
|---|---|
| `.github/workflows/backup.yml` | Rotina diária (03:17, Brasília): banco + Storage → teste de restauração isolado → cifra → cópia diária (30 dias) e, no dia 1º, cópia mensal (365 dias). Falha abre uma issue genérica e dispara o e-mail do GitHub. |
| `backup.sh` | Gera `roles.sql`, `schema.sql`, `data.sql` (oficiais do `supabase db dump`), o histórico de migrações, a impressão digital e `SHA256SUMS`. Só **lê** o banco. |
| `storage-backup.sh` | Baixa todos os arquivos de todos os buckets pelo protocolo S3 do Storage (chaves só de Storage). Só **lê**. |
| `restore-test.sh` | Sobe um Supabase **isolado e vazio** (portas 55320–55329), aplica as migrações do repositório até a versão do backup, carrega os dados e exige **impressão digital idêntica**. Nunca toca em produção. |
| `fingerprint.sql` | Impressão digital: dados de todas as tabelas de `public`, colunas, políticas (inclusive Storage), funções com permissões, gatilhos, índices, permissões, RLS, visões, tipos, buckets e objetos do Storage, contas e histórico de migrações. |
| `CONFIGURACAO.md` | O que **não** está no banco (Auth, chaves, Vercel, domínio) e precisa ficar registrado no cofre de senhas. |

## Ativar a rotina (passo a passo — feito pela Maryah, uma vez)

Nenhum valor abaixo vai para arquivo, chat ou commit. Tudo é colado direto nas telas do GitHub/Supabase.

1. **Par de chaves de cifra (no seu computador).** `age-keygen -o conexo-backup-chave.txt`. O arquivo tem a chave
   **privada** (linha `AGE-SECRET-KEY-…`) e mostra a **pública** (`age1…`). Guarde o arquivo inteiro no cofre de
   senhas **e** numa cópia offline (pendrive em local seguro). Sem ele, nenhum backup pode ser aberto.
2. **Repositório privado e retenção.** Com o repositório privado: Settings → Actions → General → *Artifact and log
   retention* → **400 dias** (o padrão é menor e limitaria a cópia mensal de 365 dias).
3. **Segredos e variáveis do repositório** (Settings → Secrets and variables → Actions; abas *Secrets* e *Variables*):
   | Tipo | Nome | Valor |
   |---|---|---|
   | Secret | `SUPABASE_DB_URL` | Supabase → Connect → *Session pooler* (IPv4), com a senha do banco. |
   | Variable | `BACKUP_AGE_RECIPIENT` | A chave **pública** `age1…` do passo 1. |
   | Secret | `STORAGE_S3_ACCESS_KEY_ID` | Supabase → Storage → Settings → *S3 Connection* → habilitar → *New access key*. |
   | Secret | `STORAGE_S3_SECRET_ACCESS_KEY` | Idem (aparece uma vez só). |
   | Variable | `STORAGE_S3_ENDPOINT` | O *Endpoint* mostrado na mesma tela (`https://<ref>.storage.supabase.co/storage/v1/s3`). |
   | Variable | `STORAGE_S3_REGION` | A *Region* da mesma tela (`sa-east-1`). |
   As chaves S3 dão acesso **só ao Storage** (não ao banco nem ao Auth). Sem elas, a rotina salva só o banco e
   avisa. Hoje não há arquivos no Storage de produção; a cópia passa a importar quando houver anexos.
4. **Aviso de falha.** github.com → Settings (do seu usuário) → Notifications → *Actions*: marcar e-mail e
   *Only notify for failed workflows*. A rotina também abre a issue "Backup diário falhou" (rótulo `backup`).
5. **Publicar o arquivo da rotina** na branch padrão (faz parte da publicação — ver `docs/PUBLICACAO-BLOCO-A.md`).
   O GitHub só agenda workflows que estão na branch padrão.
6. **Primeira execução manual:** Actions → *Backup diário (Conexo)* → *Run workflow*. Conferir no resumo o tamanho,
   o SHA-256 e "Restauração isolada: validada".
7. **Teste de abertura (mesmo dia):** baixe o artefato e faça a seção "Abrir um backup" abaixo.

Com o projeto **hibernado** a rotina falha (não conecta) — e o aviso de falha vira o alarme de que o portal está fora.

## Retenção

- **30 cópias diárias:** cada execução fica 30 dias como artefato e é apagada automaticamente depois.
- **12 cópias mensais:** no dia 1º, a mesma execução guarda também `mensal-…` por 365 dias.
- **Cópia independente do Supabase:** os artefatos ficam no GitHub, fora da conta Supabase. Como segunda cópia fora
  das duas plataformas, no 1º dia útil do mês baixar a cópia mensal (ainda cifrada) para o Drive da Conexo. Manter 12
  meses e apagar as mais antigas — contém dados pessoais (LGPD: guardar só o necessário).
- **Espaço e custo (14/12/2026):** banco de 15 MB (a maior parte é estrutura interna do Supabase), Storage vazio; cada
  pacote cifrado deve ter poucos MB. 30 diárias + 12 mensais ≈ 42 pacotes, bem abaixo dos 500 MB de armazenamento de
  Actions do plano gratuito do GitHub. Tempo de execução estimado de 10 a 15 min/dia ≈ 300–450 min/mês, dentro dos
  2.000 min/mês gratuitos para repositório privado. **Custo previsto: zero.** Quando houver fotos de casos no Storage,
  conferir o tamanho do pacote no resumo da execução; passando de ~10 MB, a cópia dos arquivos deve ir para um destino
  próprio (decisão futura).
- **Antes de cada publicação:** rodar a rotina manualmente e anotar o nome do artefato no registro da publicação.

## Abrir um backup (e teste mensal de recuperação)

```bash
# 1) Conferir integridade e decifrar (no seu computador; a chave privada nunca sai do cofre/pendrive):
sha256sum backup-conexo-AAAAMMDDTHHMMSSZ.tar.gz.age     # igual ao .sha256 do artefato
age -d -i conexo-backup-chave.txt backup-conexo-AAAAMMDDTHHMMSSZ.tar.gz.age | tar -xz   # cria ./pacote
# 2) Teste de recuperação ISOLADO (Docker + Supabase CLI; não toca em produção):
./ops/backup/restore-test.sh pacote/banco               # precisa terminar com "impressão digital idêntica"
```

Fazer isso uma vez por mês prova que a chave privada guardada ainda abre os backups (a rotina diária prova o resto).

## Restaurar de verdade (desastre)

Nunca restaurar por cima do projeto de produção existente. Restaurar num **projeto novo** e trocar o portal para ele:

1. Criar um projeto novo no Supabase (mesma região) e anotar a string de conexão.
2. Estrutura pelas migrações do repositório (o `schema.sql` do dump alarga permissões — ver abaixo):
   `supabase link --project-ref <novo>` e `supabase db push` (na pasta `packages/db`), até a versão do backup.
3. Dados: `psql "$NOVO_DB_URL" --single-transaction -v ON_ERROR_STOP=1 -c "SET session_replication_role = replica"`
   `-c "TRUNCATE <tabelas do data.sql> CASCADE" -f pacote/banco/data.sql -f pacote/banco/history_data.sql`
   (as tabelas são as linhas `COPY` do próprio `data.sql`; o `restore-test.sh` mostra o comando exato).
4. Conferir: `psql "$NOVO_DB_URL" -qAt -f ops/backup/fingerprint.sql` igual a `pacote/banco/fingerprint.txt`.
5. Storage: `aws s3 sync pacote/storage/<bucket> s3://<bucket> --endpoint-url <endpoint S3 do novo projeto>`.
6. Refazer o que não está no banco seguindo `CONFIGURACAO.md` (Auth, URLs, SMTP) e trocar as variáveis da Vercel
   para o novo projeto. Republicar. As senhas dos usuários vêm no backup (hash); as sessões abertas caem.

## Por que a estrutura vem das migrações, e não do `schema.sql`

Teste de 24/11/2026: restaurar o `schema.sql` do dump num projeto novo **alarga as permissões** (o dump grava só os
GRANTs, e um projeto novo do Supabase dá tudo a `anon`/`authenticated` por padrão) e **não traz as políticas do
Storage**. Com a estrutura vinda das migrações e só os dados do dump, a impressão digital volta **idêntica**. O
`schema.sql` continua no pacote como referência.

## Segurança (conferido em 14/12/2026)

- Senha do banco: só nos segredos do repositório no GitHub; mascarada também isoladamente; nenhum passo usa `set -x`.
- Logs: só contagens, impressões digitais (hashes), tamanho e SHA-256 do pacote. Nenhum nome, e-mail ou dado.
- Artefato: só o `.tar.gz.age` e seu `.sha256`; o passo de envio recusa um arquivo que não comece com o cabeçalho age.
- O pacote em claro só existe no disco temporário do runner (descartado ao fim da execução) e é apagado após cifrar.
- `.gitignore` cobre `.env*`; nenhum backup, chave ou string de conexão está no repositório.
- Permissões do workflow: `contents: read`; só o job de aviso tem `issues: write`, e não recebe segredos.

## Rodar à mão (sem GitHub)

```bash
export SUPABASE_DB_URL='postgresql://postgres.<ref>:<SENHA>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres'
./ops/backup/backup.sh ~/Backups/conexo-$(date +%Y%m%d)
./ops/backup/restore-test.sh ~/Backups/conexo-$(date +%Y%m%d)
```
