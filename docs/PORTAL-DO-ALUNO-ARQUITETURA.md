# Portal do Aluno — Arquitetura (v1, decisões incorporadas)

> Status: **arquitetura v1 aprovada · Etapa 1 APROVADA (06/10/2026) · direção visual oficial: Conexo / Dark Glass · Etapa 6 · Meus casos APROVADA / CONCLUÍDA (21/10/2026; ver "Marco — ETAPA 6") · Etapa 7 · Minha Produção APROVADA / CONCLUÍDA (23/10/2026; ver "Marco — ETAPA 7").** Etapa 2 autorizada; ambiente em configuração (ver seção S).
> v0: 06/10/2026 · v1: 06/10/2026 — decisões da coordenação incorporadas (ver seção P, "Alterações v0 → v1").
> Data de referência: primeira turma em **fevereiro de 2027**. Base: especificação "Portal do Aluno da Especialização" + leitura do repositório atual
> (portal público de cronograma, `docs/ARQUITETURA.md`).

---

## 0. Leitura crítica — inconsistências e riscos encontrados

Antes da proposta, os pontos da especificação que **conflitam entre si, com o sistema que já existe, ou que
escondem complexidade**. Cada um tem uma recomendação; as decisões tomadas e as ainda abertas estão na seção N.

### 0.1 Já existe um portal — e ele tem outra "fonte da verdade"

O repositório já contém um portal **público** (sem login) de cronograma, professores, materiais, estoque e
equipamentos. Nele, **a planilha Google é soberana**: módulos, aulas e professores são cadastrados na planilha, e
a área `/coordenacao` grava direto nela.

A nova especificação pede que o **admin edite módulos e cronograma no painel**, com banco PostgreSQL. Se as duas
coisas coexistirem sem decisão, teremos **cronograma cadastrado em dois lugares** — exatamente o que o projeto
anterior foi desenhado para evitar.

| Opção | Como fica | Prós | Contras |
|---|---|---|---|
| **A. Banco vira a fonte acadêmica** *(recomendada)* | Módulos, aulas e professores migram (uma vez) da planilha para o banco. O portal público passa a ler do banco. A planilha continua só para **logística** (materiais, estoque, equipamentos, cachês). | Uma fonte só; vínculos reais (conteúdo↔módulo, caso↔módulo) com integridade; multi‑turma nativo. | A coordenação deixa de editar cronograma na planilha e passa a usar o painel. |
| B. Planilha continua soberana, banco espelha | Job sincroniza planilha → banco a cada X min (só leitura). | Nenhuma mudança de hábito. | Duas cópias; vínculos quebram quando alguém renomeia/reordena na planilha; multi‑turma na planilha fica frágil. |
| C. Dois sistemas separados | Portal do aluno com cronograma próprio. | Isolamento total. | Cadastro duplo. **Não recomendo.** |

**✅ Decidido: opção A.** O banco é a fonte acadêmica oficial (módulos, aulas, docentes, cronograma). A planilha
permanece para logística, materiais, estoque, equipamentos, cachês e controles operacionais. Executada na Etapa 3,
com a planilha atual servindo de carga inicial (migração única). A área `/coordenacao` do portal público deixa de
editar módulos/aulas/professores na planilha; continua editando só as abas de logística.

### 0.1b Portal público mantido, separado, lendo a mesma fonte

**✅ Decidido:** o portal público continua existindo, atendendo professores e logística, **separado** do Portal do
Aluno, mas lendo as informações acadêmicas **do mesmo banco**. Arquitetura:

```
                    ┌──────────────────────── mesmo repositório (npm workspaces) ───────────────────────┐
                    │                                                                                  │
 Supabase (SP) ◄────┤  apps/aluno    Portal do Aluno — login obrigatório, RLS, painel admin/coordenação │
  fonte acadêmica   │  apps/publico  Portal público atual — sem login; lê do banco só uma VIEW pública  │
                    │                (módulos/aulas/docentes publicados) + planilha (logística)        │
 Google Sheets ◄────┤  packages/ui   design system Conexo (tokens, fontes, componentes)                │
  logística         │  packages/db   migrações, tipos gerados, clientes Supabase, consultas            │
                    └──────────────────────────────────────────────────────────────────────────────────┘
```
- Dois projetos na Vercel (domínios/subdomínios próprios), um código de design compartilhado.
- O portal público acessa o banco com uma credencial **somente leitura** restrita a views públicas
  (`public_modules`, `public_schedule`, `public_teachers`) — nunca a tabelas de alunos. O mesmo princípio de
  "whitelist" que hoje protege as colunas privadas da planilha.

### 0.2 Dois logins diferentes

O portal atual usa **login Google** (sessão própria). A especificação pede **e-mail e senha** com Supabase Auth.
Recomendação: **unificar em Supabase Auth**, que oferece e-mail+senha **e** "Entrar com Google" no mesmo cadastro.
Professores que já entram com Google continuam entrando com Google. (A área de edição de logística do portal
público pode migrar para o mesmo login numa etapa posterior; não bloqueia nada.)

### 0.3 "Professor" é duas coisas diferentes

A especificação usa "professor" para:
1. **Docente convidado** que dá aula num módulo (aparece no cronograma e nas videoaulas; ~60 pessoas; muitos
   nunca vão logar);
2. **Coordenação**, que acompanha alunos e vê casos.

Se o papel `PROFESSOR` puder "visualizar alunos e acompanhar casos", **todo docente convidado veria casos de
pacientes e dificuldades dos alunos** — o que contradiz a minimização de dados.

**Recomendação:**
- `teachers` (docentes) é uma **entidade de conteúdo**, não um usuário. Pode, opcionalmente, estar ligada a um login.
- Papéis de acesso: `admin`, `coordenacao`, `professor`, `aluno`.
  - `coordenacao`: vê produção e casos da(s) turma(s) que coordena.
  - `professor` (MVP): vê conteúdos e cronograma; **não vê casos**. Futuramente: vê só casos em que foi marcado
    como supervisor.

**✅ Decidido:** docente (`teachers`) é entidade de conteúdo, separada de usuário com permissões. Professor
convidado **não vê casos** no MVP. **Admin e coordenação** acompanham casos e produção. Acesso adicional a casos
só por autorização explícita (concedida pelo admin, registrada e revogável — estrutura prevista, interface no MVP 2).

### 0.4 "Privada" não significa "invisível para a coordenação"

A seção 16 diz "produção privada por padrão", e a 18 diz que a coordenação vê alunos com pouca produção. As duas
coisas são compatíveis, **mas o aluno precisa saber disso**. A opção de privacidade controla **a visibilidade para
os colegas**, não para a coordenação. Isso deve estar escrito na tela de privacidade e no termo de uso.

### 0.5 Ranking em turma pequena reidentifica

Com turmas de ~10–20 alunos, mesmo números agregados são identificáveis ("quem tem só 3 procedimentos?"). E um
ranking com poucos participantes expõe quem não aparece. Recomendações:
- ranking só é exibido quando **≥ 5 alunos** optaram por participar (configurável);
- ordenar por **diversidade** (categorias distintas) e não por volume; nenhum "1º lugar";
- **fica para o MVP 2** — não é necessário para colocar alunos usando.

### 0.6 IA no registro: camada opcional, nunca dependência

A meta é registrar um caso em **< 1 minuto**. Digitar "Preparo e cimentação de dois onlays nos dentes 36 e 37",
esperar a IA e conferir a classificação leva mais tempo do que tocar em **[Onlay] [×2] [36] [37]** numa lista de
procedimentos frequentes. E o princípio 12 diz: "não implementar IA onde regras simples bastam".

~~Recomendação v0: IA só no MVP 2.~~ **✅ Decidido (v1): IA já no MVP 1, como camada opcional.**
- **Caminho principal:** seleção estruturada rápida (procedimentos recentes/frequentes no topo, busca com
  sinônimos, dentes opcionais).
- **Caminho alternativo:** botão **"Descrever o que fiz"** → texto livre → a IA **sugere** procedimento,
  quantidade, dentes e temas → o formulário estruturado aparece **pré‑preenchido** → o aluno **confirma ou
  corrige** antes de salvar. Nada é consolidado sem confirmação. O texto original é sempre preservado.
- **Dificuldade clínica:** a IA também sugere temas (`topics`) a partir do texto; o aluno confirma.
- **IA indisponível** (falha, lentidão, desligada por configuração): o botão some ou avisa "sugestão
  indisponível", e todo o resto funciona igual — registro, produção, recomendações (que usam só os temas
  confirmados). Detalhes em H.

### 0.7 "Dificuldade" precisa de um vocabulário para virar dado

O dashboard da coordenação mostra "dificuldades mais relatadas: 1. Isolamento 2. Preparo…". Isso exige que o
texto livre seja **mapeado para temas** — e a recomendação de conteúdo e o "abrir no workflow" dependem do mesmo
mapeamento.

**Essa é a peça central da arquitetura:** uma **taxonomia única de temas** (`topics`), mantida pelo admin, que
etiqueta **conteúdos da biblioteca, nós de workflow e dificuldades relatadas**. Com ela, a "conexão entre as áreas"
(seção 19) vira consultas simples no banco:

```
dificuldade relatada ──(aluno escolhe / IA sugere)──► tema "substrato-escurecido"
                                                        │
                    ┌───────────────────────────────────┼─────────────────────────────┐
                    ▼                                   ▼                             ▼
     conteúdos com esse tema               nó de workflow com esse tema     contagem no dashboard
     ("Conteúdos que podem ajudar")        ("Explorar no Workflow")         ("Dificuldades mais relatadas")
```

No MVP 1, o aluno **marca 1–3 temas** na dificuldade; as sugestões vêm da IA (quando disponível) e, sempre, da
correspondência por palavra‑chave/sinônimo. Em ambos os casos a recomendação **é uma consulta ao banco** — a IA nunca
gera títulos, logo **é impossível recomendar algo inexistente**.

### 0.8 O que conta como "1 procedimento"?

"Resina anterior 8": 8 dentes? 8 sessões? 8 pacientes? "Clareamento 3": 3 pacientes ou 3 arcadas? Sem essa
regra, os números de produção não são comparáveis entre alunos. **Recomendação:** cada procedimento cadastrado
tem uma **unidade de contagem** definida pelo admin (`por dente` | `por elemento/peça` | `por arcada` |
`por paciente/caso`), e a tela de registro pede a quantidade nessa unidade.

**✅ Decidido:** unidade configurável por procedimento. **A taxonomia de procedimentos (lista, categorias,
unidades) será definida separadamente com a coordenação clínica antes da etapa de produção** — o sistema nasce
com o cadastro vazio e o admin preenche. Os testes usam uma lista fictícia.

### 0.9 Caso × consulta × data

A especificação tem **"Data da clínica"** (uma data) no caso e, dentro do caso, um **mapa com várias consultas**.
Um caso de laminados tem 4–6 consultas em meses diferentes. Quando a produção é contada — no registro do caso ou
quando a consulta é marcada REALIZADA?

**Recomendação:**
**✅ Decidido.**
- **Caso** = paciente + plano de tratamento (agrupador). Uma mesma pessoa/caso tem várias consultas e vários
  procedimentos realizados.
- **Procedimento realizado** = linha com data, procedimento, quantidade, dentes — é **isso** que alimenta a produção.
- Registro rápido: criar caso + 1º procedimento realizado numa só tela (< 1 min).
- Mapa de tratamento: consultas planejadas; ao marcar uma como REALIZADA, o app oferece "registrar o que foi
  feito nesta consulta" (pré‑preenchido). Assim o mapa e a produção **não divergem**.

### 0.10 Construtor visual de workflows é o item mais caro do projeto

Um editor de nós arrastáveis, com validação, versionamento e pré‑visualização, é sozinho do tamanho de metade do
MVP. Não é motivo para não fazer — é motivo para **fazer em duas camadas** (seção G): primeiro o motor e um
editor estruturado com visualização do grafo; depois o canvas de arrastar e soltar.

### 0.11 Outros pontos menores

- **"O aluno pertence a uma ou mais turmas"**: modelamos `enrollments` N:N desde o início (custo zero), mas a
  interface do MVP assume **uma turma ativa** por aluno.
- **Link do Smile Cloud pode conter dados do paciente** na URL ou ser um link público de compartilhamento.
  Orientar o aluno a colar o link interno (que exige login no Smile Cloud) e validar o domínio.
- **Exclusão de caso** precisa de regra: some da produção? Recomendação: exclusão real (com confirmação); a
  produção é recalculada.
- **Fim da especialização**: o que acontece com os casos do aluno após 30 meses? Precisa de política de retenção
  (seção J).
- **Progresso de vídeo** é útil ("continuar de onde parou", "pré‑módulo concluído"), mas o rastreamento fino por
  segundo é desnecessário: basta "iniciado / concluído" + último ponto.
- **"Conteúdo obrigatório pendente"** só funciona se o aluno marcar como lido (artigos/PDFs) — o sistema não tem
  como saber que um PDF externo foi lido. Botão "Marcar como concluído".

---

## A. Visão do produto

**O que é:** o ambiente de formação do aluno durante os 30 meses — não uma área de membros. Ele organiza o que o
aluno **precisa saber** (cronograma e preparação), **aprende** (biblioteca), **pensa** (workflows de raciocínio),
**faz** (casos e mapa de tratamento) e **percebe sobre si** (produção e lacunas), e fecha o ciclo indicando o
que estudar a seguir.

**Proposta de valor, em uma frase:** *"Cada caso que o aluno atende vira, em menos de um minuto, um registro da
sua exposição clínica e um caminho de estudo personalizado — usando só o acervo real da especialização."*

**Para quem gera valor:**
- **Aluno:** sabe o que fazer agora; enxerga a própria evolução; recebe estudo dirigido às suas dificuldades.
- **Coordenação:** enxerga lacunas da turma com dados (procedimentos pouco realizados, dificuldades recorrentes) e
  ajusta clínicas e aulas.
- **Instituição:** acervo de aulas organizado e protegido; workflows como ativo pedagógico próprio.

**O que não é:** prontuário, repositório de fotos (Smile Cloud continua), rede social, sistema de notas.

**Ciclo do produto:**
```
APRENDER (biblioteca, pré-módulo) → RACIOCINAR (workflow) → PLANEJAR (mapa de tratamento)
   ↑                                                                    ↓
APRENDER DE NOVO ← ENTENDER A EVOLUÇÃO (produção, lacunas) ← REGISTRAR ← EXECUTAR (clínica)
   (recomendações por tema)
```

---

## B. Arquitetura de informação (sitemap)

Ajustes em relação à navegação proposta: **"Turma" entra em "Clínica"** (produção da turma é um contexto da sua
produção, e é opcional) e **"Biblioteca" e "Conteúdos" viram uma coisa só** (eram dois nomes para o mesmo lugar).
Ficam 5 itens principais — cabem na barra inferior do celular.

```
ALUNO (barra inferior no celular · barra lateral no desktop)
│
├── Início                                   /
│     próximo módulo · o que fazer agora · pré-módulo pendente · avisos
│     timeline de módulos · atalhos (Novo caso · Workflow) · recomendados para você
│
├── Especialização
│     ├── Cronograma                         /cronograma           timeline de todos os módulos
│     └── Módulo                             /modulos/[n]          programação · antes · durante/depois
│
├── Aprender
│     ├── Biblioteca                         /biblioteca           busca · filtros · continuar assistindo
│     ├── Conteúdo                           /biblioteca/[slug]    player · materiais · relacionados
│     └── Temas                              /biblioteca/temas/[tema]   (tudo sobre um tema: aulas + workflows)
│
├── Pensar
│     ├── Workflows                          /workflows            cenários publicados
│     └── Workflow (player)                  /workflows/[slug]?no=[chave]
│
├── Clínica
│     ├── Meus casos                         /casos                lista + [+ Novo caso]
│     ├── Novo caso (registro rápido)        /casos/novo
│     ├── Caso                               /casos/[id]           resumo · procedimentos · reflexão · recomendações
│     │     └── Mapa de tratamento           /casos/[id]/mapa      kanban horizontal de consultas
│     ├── Minha produção                     /producao             totais · distribuição · evolução · lacunas
│     └── Produção da turma (opcional)       /producao/turma       só se o aluno participa (MVP 2)
│
└── Perfil                                   /perfil
      ├── Minha conta                        senha · e-mail
      └── Privacidade                        participação na turma · o que a coordenação vê · termo

COORDENAÇÃO / PROFESSOR                       /coordenacao
├── Visão da turma        totais · distribuição · evolução mensal · diversidade
├── Lacunas               procedimentos pouco realizados · alunos com pouca produção
├── Dificuldades          temas mais relatados (contagem; texto só para coordenação)
└── Aluno                 /coordenacao/alunos/[id]   produção + casos (sem dados de paciente além do identificador)

ADMIN                                         /admin
├── Turmas                (criar, datas, ativa/encerrada)
├── Pessoas               alunos · docentes · coordenação · convites · papéis
├── Módulos e cronograma  módulo · atividades por dia · conteúdos pré/pós
├── Biblioteca            conteúdos (vídeo, artigo, livro, PDF, link) · categorias · temas · tags
├── Procedimentos         lista · categoria · unidade de contagem · sinônimos · referência de exposição
├── Workflows             lista · editor · pré-visualizar · publicar/arquivar · versões
├── Avisos                por turma, com período de exibição
└── Produção              mesmo painel da coordenação, todas as turmas

PÚBLICO (existente, sem login)                 /publico/... (ou subdomínio)  cronograma para professores
```

---

## C. Jornada do aluno

**1. Primeiro acesso.** Recebe convite por e-mail (o admin cadastra; não há autocadastro) → define senha → aceita
o termo de uso (inclui o que a coordenação vê e a orientação sobre dados de pacientes) → Início.

**2. Início, numa terça qualquer.** Vê em 5 segundos:
```
PRÓXIMO MÓDULO · em 9 dias
MÓDULO 07 · 18–20 AGO
Reabilitação estética · João Silva, Maria Souza
PREPARE-SE  2 de 3 obrigatórios concluídos   [Ver preparação →]
─────────────────────────────
01 ✓ ─ 02 ✓ ─ … ─ 06 ✓ ─ 07 ● ─ 08 ─ 09
─────────────────────────────
[+ Registrar caso]   [Workflow clínico]
PARA VOCÊ  ▶ Controle de profundidade de preparo · 18 min   (porque você relatou "preparo cervical")
AVISO  Clínica de sábado começa às 8h
```

**3. Preparação para o módulo.** Abre o módulo → aba "Antes" → itens marcados **Obrigatório / Recomendado /
Complementar** → assiste a aula gravada (progresso salvo automaticamente) → lê o artigo e toca "Marcar como
concluído". O contador da Início atualiza.

**4. Consumo de conteúdo.** Biblioteca → busca "cimentação" → filtra por categoria → assiste → "Relacionados"
mostra conteúdos com os mesmos temas e "Explorar no workflow: Cimentação adesiva".

**5. Uso do workflow.** Pensar → "Alteração estética anterior" → responde "Qual a principal alteração?" → COR →
"O substrato apresenta escurecimento significativo?" → SIM → nó de orientação ("Antes de decidir, observe…") com
"Conteúdos para aprofundar" → chega a um resultado com **caminhos possíveis e critérios de cada um**. Pode voltar
qualquer passo; o trajeto fica visível como trilha.

**6. Atendimento clínico.** Antes: no caso, monta o mapa (Consulta 01 Planejamento → 02 Mock‑up → 03 Preparo →
04 Cimentação). Abre o Smile Cloud pelo botão do caso quando precisa das fotos.

**7. Registro do caso (< 1 min).** No celular, ao sair da clínica:
```
NOVO CASO
Paciente*        [ M.A.S. ]            ← iniciais/código, nunca nome completo
Data*            [ hoje ]
O que você fez?* [Onlay ×][+]          ← chips: seus mais usados aparecem primeiro
Quantidade       [ 2 ]   Dentes [36][37]  (opcional)
Módulo           [ 07 ]  (pré-selecionado pela data)
Smile Cloud      [ colar link ]  (opcional)
Maior dificuldade  [ texto livre ]  → sugere temas: (Preparo) (Cimentação)
Maior facilidade   [ texto livre ]
Faria diferente?   [ opcional ]
                                   [ Salvar ]
```
Obrigatórios: paciente, data, procedimento. O resto pode ser completado depois.
Alternativa: **[Descrever o que fiz]** → "Preparo e cimentação de dois onlays nos dentes 36 e 37" → o formulário
acima aparece preenchido (Onlay · 2 · 36, 37 · temas: preparo, cimentação) → o aluno confere e salva. Sem IA
disponível, o botão avisa e o formulário estruturado segue normal.

**8. Atualização da produção.** Ao salvar, "Minha produção" já reflete (cálculo direto no banco, sem fila).

**9. Recomendação.** A tela de confirmação mostra:
```
CASO REGISTRADO ✓
CONTEÚDOS QUE PODEM AJUDAR NESTE PONTO  (tema: preparo cervical)
▶ Controle de profundidade de preparo · Prof. X · 18 min
▶ Acabamento cervical · Prof. X · 12 min
EXPLORAR NO WORKFLOW → Laminados: definição de término cervical
```

**10. Entender a evolução.** "Minha produção" → barras por procedimento, evolução mensal e, em tom neutro:
"Procedimentos com pouca exposição até agora: Coroas · Laminados — vale conversar com a coordenação sobre
oportunidades nas próximas clínicas."

---

## D. Jornada do admin

| Tarefa | Como |
|---|---|
| **Criar turma** | Admin → Turmas → Nova: nome ("Turma 2027"), início, fim, status. Copiar módulos de outra turma (opcional). |
| **Cadastrar alunos** | Pessoas → Convidar (um a um ou colando lista de e-mails) → escolhe turma e papel → e-mails de convite enviados. |
| **Criar módulo** | Módulos → Novo: número, tema, descrição, datas, docentes. Aba "Programação": adicionar atividades (dia, início, fim, docente, assunto, tipo). Aba "Antes"/"Durante": **vincular itens da biblioteca** (busca) e marcar Obrigatório/Recomendado/Complementar. |
| **Cadastrar aula** | Biblioteca → Novo conteúdo → tipo Vídeo → faz upload no serviço de vídeo (direto do painel, sem passar pelo servidor) ou cola o ID → título, docente, descrição, categoria, **temas**, procedimentos relacionados, materiais anexos (PDF). Duração vem do serviço de vídeo. Status: rascunho/publicado. |
| **Cadastrar procedimento** | Procedimentos → Novo: nome, categoria, **unidade de contagem**, sinônimos ("faceta cerâmica", "lente de contato" → Laminado cerâmico), referência de exposição (opcional), ordem. |
| **Criar workflow** | Workflows → Novo → editor: cria nós (pergunta, orientação, alerta, conteúdo, resultado, referência), liga respostas a nós, associa temas e conteúdos da biblioteca. "Pré‑visualizar como aluno". "Publicar" valida a árvore (sem nós órfãos, sem becos sem saída, sem conteúdo arquivado) e gera uma versão imutável. |
| **Vincular conteúdo** | Em três lugares, sempre por busca no catálogo (nunca texto livre): módulo (antes/durante), nó de workflow, e via **temas** (automático: conteúdos com o tema aparecem nas recomendações). |
| **Acompanhar produção** | Produção → escolhe turma: totais, distribuição, evolução, lacunas, dificuldades por tema, alunos abaixo da referência. Clica num aluno para ver detalhes. |
| **Avisos** | Avisos → Novo: texto curto, turma, de/até. |

### D.1 Painel admin para uma pessoa não técnica (requisito do MVP 1)

A principal operadora no início é a coordenadora, sozinha. Regras de interface do painel:
- **Linguagem do dia a dia**, nunca termos técnicos ("Publicar para os alunos", não "status = publicado"); nenhum
  ID, slug ou JSON visível.
- **Vínculos sempre por busca** ("comece a digitar o nome da aula…"), nunca por códigos.
- **Rascunho salvo automaticamente**; nada se perde ao fechar a aba.
- **"Ver como aluno"** em módulo, conteúdo e workflow, antes de publicar.
- **Nada some de verdade por engano:** conteúdos e workflows são arquivados (com "restaurar"), e exclusões pedem
  confirmação dizendo o que será afetado ("esta aula está em 2 módulos e 1 workflow").
- **Avisos claros antes de publicar** (workflow incompleto, módulo sem data, aula sem vídeo) apontando onde corrigir.
- Ajuda curta em cada campo e estados vazios que explicam o próximo passo.
- Desktop/notebook como alvo principal do painel; leitura e pequenas edições funcionam no celular.

---

## E. Banco de dados

PostgreSQL (Supabase). Convenções: `id uuid`, `created_at`, `updated_at`; textos de enumeração como `enum` do
Postgres; exclusão de conteúdos institucionais é **arquivamento** (`archived_at`), nunca `DELETE`, para não quebrar
vínculos.

### E.1 Pessoas e acesso
```
auth.users                (Supabase) e-mail, senha (hash), provedor
profiles                  id = auth.users.id · full_name · display_name · role (admin|coordenacao|professor|aluno)
                          · teacher_id? · accepted_terms_at
cohorts                   id · name ("Turma 2027") · slug · starts_on · ends_on · status (ativa|encerrada)
enrollments               user_id · cohort_id · role_in_cohort (aluno|coordenacao) · status
                          PK (user_id, cohort_id)
privacy_settings          user_id · share_with_cohort bool default false · updated_at
```
Um único `role` global em `profiles` + o vínculo por turma em `enrollments` resolve "coordenação da Turma 2027".
Uma tabela `roles` separada é desnecessária com 4 papéis fixos.

### E.2 Cronograma (específico da turma)
```
teachers                  id · name · slug · specialty · short_bio · photo_url · user_id?
modules                   id · cohort_id · number · title · description · starts_on · ends_on · status
module_teachers           module_id · teacher_id
schedule_items            id · module_id · day_date · starts_at · ends_at · period · title
                          · activity_type (teorica|laboratorial|clinica|hands-on|…) · notes
schedule_item_teachers    schedule_item_id · teacher_id
module_contents           module_id · content_id · phase (antes|durante|depois)
                          · requirement (obrigatorio|recomendado|complementar) · position · note
announcements             id · cohort_id · body · visible_from · visible_until
```

### E.3 Biblioteca (compartilhada entre turmas)
```
categories                id · name · slug · position                 (Dentística, Prótese, …)
topics                    id · name · slug · description · synonyms text[]   ← TAXONOMIA CENTRAL
contents                  id · kind (video|artigo|livro|capitulo|pdf|slides|link)
                          · title · slug · description · category_id · duration_seconds
                          · video_provider · video_id · url · file_path · citation
                          · status (rascunho|publicado|arquivado) · search_vector (tsvector)
content_teachers          content_id · teacher_id
content_topics            content_id · topic_id · weight
content_procedures        content_id · procedure_id
content_attachments       content_id · title · file_path | url
content_cohorts           content_id · cohort_id         (vazio = disponível para todas as turmas)
content_progress          user_id · content_id · status (iniciado|concluido) · position_seconds · updated_at
```
`tags` livres foram absorvidas por `topics`: duas taxonomias paralelas (tags e temas) divergem com o tempo.
`categories` organiza a navegação; `topics` liga as áreas.

### E.4 Procedimentos e produção
```
procedure_categories      id · name                      (Restauração direta, Restauração indireta, …)
procedures                id · category_id · name · slug · count_unit (dente|peca|arcada|caso)
                          · synonyms text[] · active
procedure_topics          procedure_id · topic_id        (ex.: Laminado → preparo minimamente invasivo, cimentação)
exposure_references       cohort_id · procedure_id · reference_count · note     (MVP 2)
```

### E.5 Casos (dados do aluno — isolados por RLS)
```
clinical_cases            id · owner_id · cohort_id · patient_label (iniciais/código)
                          · module_id? · supervisor_teacher_id? · smile_cloud_url
                          · summary · difficulty_text · ease_text · do_differently_text
                          · cover_path? · cover_updated_at?      (foto de capa opcional — ver E.5.1)
                          · created_at · updated_at
case_difficulty_topics    case_id · topic_id · source (aluno|ia|palavra-chave) · confirmed bool
performed_procedures      id · case_id · owner_id · procedure_id · performed_on · quantity · teeth smallint[]
                          · session_id? · original_text? · classified_by (manual|ia) · ai_confidence?
treatment_sessions        id · case_id · owner_id · position · title · planned_on · plan_text
                          · notes · status (planejada|realizada)
```

#### E.5.1 Foto de capa do caso (aprovada em 06/10/2026)
Uma foto **opcional** por caso, só para identidade visual e reconhecimento rápido (card em Meus casos, topo da página do
caso, miniaturas no Início). **Não é galeria nem documentação clínica** — isso continua no Smile Cloud.
- **Armazenamento:** Supabase Storage, bucket **privado** `case-covers` (nunca público), caminho
  `{owner_id}/{case_id}/cover.jpg`. A coluna `cover_path` guarda só o caminho.
- **Acesso:** políticas RLS em `storage.objects` espelham as do caso: lê quem pode ler o caso (o próprio aluno, a
  coordenação da turma, admin, e quem tiver `case_access_grants`); grava/substitui/remove só o dono do caso.
- **Entrega:** URL assinada de curta duração (ex.: 10 min) gerada no servidor a cada exibição; nada de URL
  permanente ou indexável.
- **Upload:** aceito só JPEG/PNG/HEIC/WebP até ~10 MB; o servidor converte para JPEG/WebP, **remove metadados
  (EXIF, GPS)**, redimensiona (ex.: 1600 px) e gera miniatura. Substituir apaga o arquivo anterior.
- **Remover / excluir caso:** apaga o arquivo; entra na mesma política de retenção dos casos (J.4).
- **Consentimento:** a instituição já colhe termo para uso de imagem; mesmo assim a imagem é tratada como dado do
  caso, com as mesmas proteções. O registro de auditoria cobre a abertura do caso pela coordenação.

```
ai_suggestions            id · owner_id · kind (procedimento|temas) · input_text · output jsonb · model
                          · latency_ms · status (aceita|corrigida|descartada|falhou) · created_at
case_access_grants        case_id|cohort_id · grantee_id · granted_by · reason · expires_at   (estrutura no MVP 1; tela no MVP 2)
audit_log                 actor_id · action · entity · entity_id · at          (ações admin + leituras de caso pela coordenação)
```
`owner_id` repetido em `performed_procedures` e `treatment_sessions` é proposital: torna as políticas RLS
triviais e rápidas (sem joins).

### E.6 Workflows (institucionais)
```
workflows                 id · title · slug · description · category_id · status (rascunho|publicado|arquivado)
                          · published_version_id? · created_by
workflow_versions         id · workflow_id · version_number · graph jsonb · published_at · published_by
                          (versão publicada = imutável; o rascunho é a versão sem published_at)
workflow_entry_points     workflow_id · node_key · topic_id      (derivada ao publicar; serve ao "abrir no workflow")
workflow_node_contents    version_id · node_key · content_id     (derivada ao publicar; integridade com a biblioteca)
workflow_runs             (MVP 2, opcional) user_id · version_id · path jsonb · finished_at
```
Por que **grafo em `jsonb` por versão** em vez de tabelas `workflow_nodes`/`workflow_edges`: o editor salva o grafo
inteiro de uma vez (atômico), versionar é copiar uma linha, e o aluno que está no meio de um workflow não é
afetado por edições. As tabelas derivadas (`entry_points`, `node_contents`) dão as consultas e a integridade
referencial que as tabelas normalizadas dariam.

### E.7 Recomendações e estatísticas
```
case_recommendations      case_id · content_id · topic_id · reason · rank · created_at
                          (registro do que foi mostrado; útil para avaliar e para não repetir)
```
`production_statistics` **não vira tabela** no MVP: com dezenas de alunos e milhares de linhas, `GROUP BY` direto
responde em milissegundos. Criamos **views** (`v_student_production`, `v_cohort_production`,
`v_cohort_difficulty_topics`) e, se um dia ficar lento, viram `materialized view` sem mudar a interface.

### E.8 Relacionamentos principais
```
cohorts 1─N modules 1─N schedule_items N─N teachers
cohorts N─N profiles (enrollments)
modules N─N contents (module_contents: fase + obrigatoriedade)
contents N─N topics N─N workflow nodes (entry points)
contents N─N procedures
profiles 1─N clinical_cases 1─N performed_procedures N─1 procedures N─1 procedure_categories
clinical_cases 1─N treatment_sessions 1─0..N performed_procedures
clinical_cases N─N topics (dificuldades)
workflows 1─N workflow_versions
```

---

## F. Autenticação e permissões

**Autenticação (Supabase Auth)**
- E-mail + senha; "Entrar com Google" opcional (útil para professores que já usam).
- **Sem autocadastro.** Contas nascem por convite do admin (`inviteUserByEmail`); o link leva a "definir senha".
- **Recuperação de senha:** fluxo padrão do Supabase (link por e-mail, válido por tempo curto) → página
  `/redefinir-senha`. E-mails enviados por SMTP próprio (Resend ou similar) com domínio da especialização — o SMTP
  embutido do Supabase tem limite baixo de envio e não serve para produção.
- **Sessão:** cookies `httpOnly`, `Secure`, `SameSite=Lax` via `@supabase/ssr`; token de acesso curto renovado
  automaticamente. Senha mínima de 10 caracteres + verificação contra senhas vazadas (recurso do Supabase).
- ~~MFA (TOTP) obrigatório para admin e coordenação~~ — **removido em 07/10/2026** (decisão N.3): todos os perfis entram só com e-mail e senha.

**Autorização em três camadas** — qualquer uma sozinha bloqueia o acesso indevido:

1. **Banco (RLS) — a garantia real.** Toda tabela com RLS ligada; sem política = sem acesso.
   ```sql
   -- funções auxiliares (security definer, estáveis)
   is_admin()                 → profiles.role = 'admin'
   coordinates(cohort_id)     → admin, ou enrollments com role_in_cohort = 'coordenacao'
   is_enrolled(cohort_id)     → enrollments ativo

   -- exemplos de política
   clinical_cases  SELECT/UPDATE/DELETE: owner_id = auth.uid() OR coordinates(cohort_id)
                   INSERT: owner_id = auth.uid() AND is_enrolled(cohort_id)
                   (coordenação: só SELECT)
   performed_procedures, treatment_sessions: mesma regra via owner_id
   contents        SELECT: status = 'publicado' AND (sem restrição de turma OR aluno matriculado) ; escrita: is_admin()
   modules, schedule_items  SELECT: is_enrolled(cohort_id) OR coordinates(cohort_id) ; escrita: is_admin()
   workflows/versions  SELECT aluno: só a versão publicada ; escrita: is_admin()
   profiles        SELECT: próprio perfil, ou coordinates(turma do perfil) ; role só alterável por admin
   ```
2. **Servidor (Next.js).** Server Components e Server Actions usam o cliente Supabase **com a sessão do
   usuário** (a RLS vale). A chave `service_role` (que ignora RLS) fica restrita a um módulo `server-only` usado
   apenas para convites e tarefas administrativas, e nunca para leituras de páginas.
3. **Rotas.** O `proxy`/middleware do Next renova a sessão e redireciona quem não está logado; os layouts de
   `/admin` e `/coordenacao` verificam o papel no servidor e devolvem 404 para quem não pode. Isso é conveniência
   de UX; **mesmo que alguém chame a API diretamente, a RLS não devolve os dados.**

**Ranking/produção da turma:** colegas **nunca** leem `clinical_cases`. A tela usa uma função
`cohort_ranking(cohort_id)` (security definer) que devolve **apenas** nome de exibição + contagens, **somente** de
quem tem `share_with_cohort = true`, e só se houver ≥ N participantes.

**Testes de segurança automatizados** (rodam a cada mudança): aluno A tentando ler/editar caso de B; aluno
lendo rascunho de workflow; aluno escrevendo em `contents`; professor lendo casos; colega lendo produção privada
— todos devem falhar **no banco**.

---

## G. Workflow engine

> **Substituído pela Etapa 9 (Workflows Clínicos, out–nov/2026).** O motor de árvore de decisão descrito abaixo (perguntas,
> caminhos, `workflow_versions.graph`) e o protótipo "Pensar → Workflow clínico" com dados fictícios foram removidos.
> O conceito atual — referência de consulta rápida por etapas clínicas, ligada ao catálogo — está na seção
> "Etapa 9 · Workflows Clínicos" (Partes 1 a 3). Texto abaixo mantido só como histórico.

### G.1 Modelo do grafo (`workflow_versions.graph`)
```ts
type Graph = {
  start: NodeKey
  nodes: Record<NodeKey, Node>          // NodeKey: slug estável ("substrato-escurecido")
}
type Node =
  | { type: 'pergunta';   title; body?; options: { label; next: NodeKey; hint? }[] }
  | { type: 'orientacao'; title; body; next?: NodeKey }               // "Antes de decidir, observe…"
  | { type: 'decisao';    title; body?; criteria: { label; next }[] } // comparação de fatores
  | { type: 'alerta';     title; body; severity: 'atencao'|'critico'; next?: NodeKey }
  | { type: 'conteudo';   title?; contentIds: uuid[]; next?: NodeKey }
  | { type: 'resultado';  title; paths: { name; criteria: string[]; considerations? }[] } // caminhos clínicos, nunca "faça X"
  | { type: 'referencia'; citation; url?; next?: NodeKey }
// comum a todos: topics?: slug[], image?: path, references?: …, contentIds?: uuid[], position {x,y} (só para o editor)
```
"Pergunta" e "Decisão" se diferenciam pela apresentação (decisão mostra critérios lado a lado); o motor trata
ambas igual: escolha → próximo nó.

### G.2 Motor (player do aluno)
- Função pura `step(graph, nodeKey, choice) → nextKey` + histórico (pilha de nós visitados) **na URL**
  (`/workflows/alteracao-anterior?no=substrato-escurecido&trilha=…`). Voltar = navegador; compartilhar = link;
  "abrir no workflow a partir de um tema" = link direto para o nó.
- Renderização no servidor; só o botão de escolha é interativo. Sem estado no banco no MVP 1.
- Conteúdos do nó são **resolvidos no banco** a cada exibição (título, docente, duração atuais; arquivados somem).
- Linguagem educacional garantida por **estrutura**, não só por texto: o tipo `resultado` não tem campo "resposta";
  tem **caminhos com critérios**. Rodapé fixo: "Ferramenta educacional de apoio ao raciocínio. Não substitui
  avaliação clínica e supervisão."

### G.3 Validação ao publicar (impede árvore quebrada)
Nó inicial existe · todo `next` aponta para nó existente · todo nó é alcançável · todo caminho termina em
`resultado` · sem ciclos (ou ciclos explicitamente permitidos — decisão: **proibir** no MVP) · perguntas com ≥ 2
opções · conteúdos vinculados estão publicados · textos obrigatórios preenchidos. Erros aparecem no editor
apontando o nó.

### G.4 Editor visual do admin — em duas camadas
**Camada 1 (MVP 1): editor estruturado + mapa.**
- Lista de nós à esquerda; formulário do nó à direita; respostas com seletor "→ ir para [nó]" (ou "+ criar nó");
  busca de conteúdos da biblioteca; temas por chips.
- Abaixo, **visualização automática do grafo** (somente leitura, com layout automático), clicável para abrir o nó.
- Pré‑visualizar como aluno. Publicar com validação.
- Vantagem: funciona bem no notebook e é ~1/3 do esforço do canvas.
- **✅ Requisito confirmado:** já no MVP 1 o admin **cria, edita, publica, despublica e arquiva** workflows
  completos (todos os 7 tipos de nó, ramificações, textos, imagens, referências, alertas, conteúdos, temas) **sem
  alterar código**. A camada 2 muda só a forma de editar, não o que é possível editar.

**Camada 2 (MVP 2, ✅ aprovado): canvas de arrastar e soltar** com **React Flow (`@xyflow/react`)**, biblioteca madura, MIT,
usada exatamente para editores de nós:
- paleta com os 7 tipos de nó; arrastar para o canvas; ligar saídas de respostas a entradas de nós;
- painel lateral com o mesmo formulário da camada 1 (reaproveitado);
- layout automático (`elkjs`/`dagre`) para organizar árvores grandes; minimapa; zoom;
- autosave do rascunho (debounce) + desfazer/refazer;
- o formato salvo é **o mesmo `Graph`** — a camada 2 não exige migração.

Alternativa avaliada e descartada: ferramentas no‑code externas (Typeform, Landbot) — não ligam com a biblioteca
nem com temas, e o conteúdo institucional ficaria fora da plataforma.

### G.5 Versionamento
Rascunho editável ↔ versão publicada imutável. "Publicar" copia o rascunho para uma nova versão numerada e aponta
`workflows.published_version_id` para ela. Despublicar = status `rascunho` (some para alunos). Arquivar = some
de tudo, mantém histórico. Restaurar versão antiga = copiar para o rascunho.

---

## H. IA

### H.1 Princípio
A IA **escolhe entre opções que já existem no banco** — procedimentos cadastrados, temas cadastrados. Ela nunca
produz um título de conteúdo. A recomendação final é **sempre uma consulta SQL**. Por construção, é impossível
recomendar uma aula inexistente.

### H.2 O que precisa de LLM e o que não precisa

| Função | Sempre disponível (regras) | Camada de IA — **MVP 1, opcional** | Precisa de RAG/embeddings? |
|---|---|---|---|
| **Classificar procedimento** | Seleção estruturada com busca por nome + sinônimos (`synonyms[]`), recentes primeiro. | "Descrever o que fiz": texto livre → LLM com **saída estruturada** (`procedure_id` restrito ao enum de IDs cadastrados, `quantity`, `teeth[]`, `confidence`). Extração de dentes por regex (notação FDI 11–48) antes do LLM. Aluno confere e corrige; texto original salvo. | Não. Catálogo de ~50–150 procedimentos cabe inteiro no prompt. |
| **Interpretar dificuldade** | Correspondência de palavras‑chave/sinônimos do texto com `topics.synonyms` → sugere chips; aluno confirma. | LLM recebe texto + lista de temas (id, nome, descrição) → devolve até 3 `topic_id` do enum + justificativa curta. Aluno confirma. | Não. Lista de temas (~50–200) cabe no prompt. |
| **Recomendar conteúdo** | SQL: conteúdos publicados com os temas confirmados ∪ ligados ao procedimento, ordenados por peso do tema, obrigatórios do módulo atual, não concluídos pelo aluno. | **Mesmo SQL — a IA não participa no MVP 1.** (MVP 2, opcional: LLM reordena os ~10 candidatos e escreve a frase "por que isto ajuda" — só com IDs da lista recebida (validado no servidor; ID fora da lista é descartado).) | Só no futuro, se o acervo passar de centenas de itens e os temas ficarem insuficientes: `pgvector` no próprio Supabase sobre título+descrição+transcrição. |
| **Busca da biblioteca** | Busca textual do Postgres (`tsvector` com dicionário português + `unaccent`). | — | Futuro: busca semântica nas transcrições. |
| **Dificuldades da turma** | Contagem de `case_difficulty_topics` confirmados. | — | Não. |

**Conclusão sobre RAG:** **não é necessário no MVP** nem provavelmente no MVP 2. A taxonomia de temas faz o papel
do "retrieval" com mais controle pedagógico (o admin decide o que é relevante para "substrato escurecido").
Embeddings entram só se o acervo crescer muito ou se quisermos buscar dentro das transcrições das aulas.

### H.3 Implementação técnica (MVP 1)
- Interfaces `ProcedureSuggester` / `TopicSuggester` com duas implementações: `RuleBased` (sempre ligada) e `LLM`
  (opcional). A de IA é ligada por variável de ambiente (`AI_SUGGESTIONS=on|off`), por turma (admin) e tem
  disjuntor: após falhas seguidas, desliga sozinha por alguns minutos. **O registro nunca depende da IA.**
- Fluxo "Descrever o que fiz": Server Action com timeout curto (~6 s) → resposta validada no servidor (Zod):
  todo `procedure_id`/`topic_id` precisa existir e estar ativo; dente fora da notação FDI é descartado; quantidade
  limitada a um intervalo plausível. Sugestão inválida = sem sugestão (nunca erro para o aluno).
- O resultado só **pré‑preenche** o formulário estruturado; salvar continua sendo um ato do aluno.
- Tabela `ai_suggestions` (texto enviado, sugestão, modelo, latência, se o aluno aceitou/corrigiu) → mede a
  qualidade e alimenta um conjunto de avaliação antes de trocar modelo ou prompt.
- Provedor: API da Anthropic (Claude), com saída estruturada (schema JSON com enums dos IDs) — o modelo fica
  configurável por variável de ambiente. Escolheremos o modelo medindo acerto em ~50 descrições de exemplo
  (escritas com a coordenação clínica, junto com a taxonomia); o custo é baixo em qualquer modelo (seção K).
- **LGPD:** como a base legal ainda será revisada (J.4), a IA pode ir para produção **desligada** e ser ligada
  depois da revisão, sem nenhuma mudança de código.
- **Minimização:** o texto enviado ao provedor **não** inclui identificador do paciente, link do Smile Cloud,
  nome do aluno nem data — só o texto do procedimento/dificuldade. Orientação na tela: "não escreva o nome do
  paciente nos campos de texto"; filtro simples remove padrões de nome/CPF/telefone antes do envio.
- Registro de cada sugestão (`classified_by`, `ai_confidence`, se o aluno corrigiu) → mede a qualidade ao longo do
  tempo.

---

## I. Vídeos

**✅ Decidido: Bunny Stream**, atrás da abstração `<VideoPlayer>` / `VideoProvider` (troca futura de provedor =
nova implementação, sem mexer nas páginas). Análise original abaixo.

**Recomendação v0: hospedagem externa com player incorporado. Primeira opção: Bunny Stream. Alternativa mais
familiar: Vimeo.** Nenhum vídeo passa pelo servidor da aplicação (upload direto do navegador do admin para o
serviço).

| Serviço | Privacidade / proteção | Custo para o nosso volume* | Mobile / performance | Observações |
|---|---|---|---|---|
| **Bunny Stream** ✅ | Restrição de domínio + **URLs assinadas com expiração** (token por aluno/sessão); DRM básico opcional. | Cobrança por uso: armazenamento + entrega por GB, ~**US$ 10–30/mês** para 1 turma. | HLS adaptativo, CDN com ponto em São Paulo; player embutido leve. | Mais barato e com proteção por token; painel menos conhecido. API simples para upload direto. |
| **Vimeo (plano pago)** | Privacidade "só incorporar em domínios específicos"; sem token por usuário (link de embed pode ser reaproveitado no domínio permitido). | Plano por faixa de armazenamento, ~**US$ 20–75/mês** (anual). | Muito bom; player conhecido. | Mais fácil para quem já usa; limites de armazenamento por plano; marca Vimeo removível só em planos pagos. |
| Cloudflare Stream | URLs assinadas; restrição de domínio. | Por minuto armazenado + minuto assistido; ~US$ 40–90/mês para ~200 h de acervo. | Excelente. | Bom, mas fica caro conforme o acervo cresce. |
| Mux | URLs assinadas, DRM. | Por minuto codificado/armazenado/entregue; tende a ser o mais caro. | Excelente; ótima API e analytics. | Pensado para produtos de vídeo grandes. Exagero aqui. |
| YouTube não listado | Nenhuma: qualquer um com o link assiste. | Grátis. | Excelente. | ❌ Não recomendado para aulas pagas. |
| Supabase Storage / Vercel | Arquivo MP4 cru, sem streaming adaptativo. | Banda cara. | Ruim em rede móvel. | ❌ Não adequado. |

\* Estimativa com ~200 h de acervo e 15–25 alunos assistindo ~15–20 h/mês cada. **Valores aproximados — conferir
na tabela atual de cada serviço antes de contratar.**

**Proteção realista:** nenhum serviço impede gravação de tela. O que reduz compartilhamento: vídeo só toca dentro
do portal logado (domínio restrito + token que expira em poucas horas), **marca d'água discreta com o e-mail do
aluno sobreposta ao player** (dissuasão), e termo de uso. DRM completo (Widevine/FairPlay) é caro e piora a
compatibilidade — não recomendo no início.

**Integração:** `contents.video_provider` + `video_id`; um componente `<VideoPlayer>` gera a URL assinada no
servidor; progresso salvo a cada ~15 s e ao pausar (`content_progress`). Trocar de provedor depois = trocar a
implementação do componente.

---

## J. Privacidade e dados (LGPD) — riscos e cuidados

> Não são orientações jurídicas. São os pontos que **precisam ser tratados** por quem responde juridicamente pela
> especialização, idealmente com apoio de um profissional de proteção de dados.

### J.1 Que dados teremos
| Dado | Titular | Sensibilidade |
|---|---|---|
| Nome, e-mail, turma, produção, dificuldades | Aluno | Pessoal; dificuldades e desempenho são dados de avaliação — exposição gera dano reputacional. |
| Identificador do paciente + procedimento + dentes + data | Paciente | Dado relacionado à **saúde** → potencialmente **dado pessoal sensível** (LGPD art. 5º II e art. 11), **mesmo com iniciais**, se for possível reidentificar (iniciais + data + clínica + dentes). |
| Link do Smile Cloud | Paciente | Pode dar acesso a fotos se for link público. |

### J.2 Recomendações de minimização (desde a arquitetura)
1. **✅ Decidido: não armazenar nome completo do paciente.** Campo "Identificação do paciente" com **iniciais ou
   código** (ex.: o código que o aluno já usa no Smile Cloud), limite de tamanho e validação que bloqueia
   formato de nome completo.
2. Nenhum campo de CPF, telefone, data de nascimento, fotos, anamnese ou diagnóstico.
3. Link do Smile Cloud: aceitar só o domínio do Smile Cloud; orientar a usar link que exige login.
4. Textos livres: aviso "não inclua dados que identifiquem o paciente".
5. IA: enviar só o texto clínico, sem identificadores (seção H.3); usar provedor com contrato de tratamento de
   dados e retenção mínima.
6. Ranking e dashboards da turma: **só agregados**, nunca caso individual; limiar mínimo de participantes.
7. **✅ Decidido:** a coordenação **vê o identificador** (iniciais/código) para localizar e discutir um caso, dentro
   das regras de acesso (RLS por turma). Cada abertura de caso individual pela coordenação fica no `audit_log`.
   Dashboards agregados continuam sem identificador.

### J.3 Segurança
- RLS em todas as tabelas + testes automatizados de isolamento (seção F).
- Banco na **região São Paulo** do Supabase (reduz transferência internacional; ainda assim Vercel/IA/vídeo podem
  processar fora do país — mapear).
- Criptografia em trânsito (TLS) e em repouso (padrão do Supabase). Backups diários (plano Pro) com retenção
  definida.
- Poucos admins; `service_role` só no servidor. (Sem 2FA desde 07/10/2026 — decisão N.3.)
- **Registro de auditoria** de ações administrativas e de acessos da coordenação a casos individuais.
- Logs da aplicação sem conteúdo de casos (só IDs).
- Cabeçalhos de segurança (CSP, HSTS), `noindex` em todo o portal do aluno.

### J.4 Pontos que precisam de tratamento jurídico/institucional
- **Quem é o controlador** (a instituição de ensino? a clínica‑escola?) e qual a **base legal** para tratar dados
  de pacientes atendidos pelos alunos (o paciente foi informado de que dados do atendimento serão usados em
  ambiente educacional?).
- **Termo de uso / aviso de privacidade para alunos**: o que é coletado, quem vê (coordenação), uso de IA, ranking
  opcional, retenção.
- **Contratos com operadores** (Supabase, Vercel, serviço de vídeo, provedor de IA, e-mail) e **transferência
  internacional** (LGPD art. 33).
- **Retenção**: por quanto tempo os casos ficam após o fim da turma? Sugestão técnica: exportação para o aluno
  (PDF/CSV da própria produção) + anonimização ou exclusão X meses após o término.
- **Direitos do titular**: aluno pode exportar e excluir seus dados; procedimento para pedidos de pacientes.
- **Plano de resposta a incidentes** (quem é avisado, em quanto tempo).
- Direitos autorais das aulas gravadas e artigos (PDFs de artigos de terceiros: preferir link/DOI ao arquivo).

---

## K. Custos recorrentes (1 turma, ~15–25 alunos)

Valores aproximados em US$ (convertidos ~R$ 5,5/US$); **conferir preços vigentes antes de contratar.**

| Item | Início (desenvolvimento/piloto) | Produção com alunos | Quando migrar |
|---|---|---|---|
| **Hospedagem — Vercel** | Hobby: grátis | **Pro: ~US$ 20/mês** (1 assento) | O Hobby é **para uso não comercial**; com a especialização em produção, Pro desde o lançamento. |
| **Banco + Auth + Storage — Supabase** | Free: grátis (pausa após 7 dias sem uso, sem backup) | **Pro: ~US$ 25/mês** (backups diários, sem pausa, 8 GB de banco, 100k usuários de Auth incluídos) | No primeiro aluno real. Nosso volume cabe com folga no Pro por anos. |
| **Autenticação** | incluída no Supabase | incluída | — |
| **E-mail transacional** (convites, senha) — Resend ou similar | grátis (~3 mil e-mails/mês) | grátis | Só se passar do limite (improvável). |
| **Vídeo** | Bunny: ~US$ 1–5 durante testes | **~US$ 10–30/mês** (Bunny) ou ~US$ 20–75/mês (Vimeo) | Cresce com o acervo e o número de turmas. |
| **IA** (MVP 1, opcional) | ~US$ 0 (desligada ou poucos testes) | **< US$ 5/mês.** Ex.: ~400 registros/mês × ~2 mil tokens de entrada + 300 de saída: com Claude Haiku 4.5 (US$ 1/US$ 5 por milhão) ≈ US$ 1,4; com Claude Sonnet 5.5 (US$ 2/US$ 10) ≈ US$ 2,8 | Só muda de ordem de grandeza se usarmos IA em leitura de transcrições. |
| **Domínio** | `.com.br` no Registro.br: ~R$ 40/ano | idem | Se já houver domínio da especialização, usar subdomínio (`portal.…`) — custo zero. |
| **Monitoramento de erros** (Sentry) | grátis | grátis (plano Developer) | Volume alto de erros/equipe maior. |
| **Outros** | — | Eventual assessoria LGPD (não recorrente) | — |
| **Total aproximado** | **~US$ 0–5/mês** | **~US$ 60–90/mês (≈ R$ 330–500)** | Cada nova turma acrescenta basicamente custo de vídeo (entrega). |

Alternativa mais barata avaliada: hospedar tudo num VPS (~US$ 10/mês) com Postgres próprio. Economiza ~US$ 40/mês,
mas transfere para vocês backup, atualização de segurança e disponibilidade de um sistema com dados de saúde.
**Não recomendo.**

---

## L. MVP

### MVP 1 — alunos usando (meta: turma de fevereiro de 2027)
- Login (convite, senha, recuperação), papéis, RLS, termo de aceite, privacidade.
- Turmas, matrículas, docentes (admin). Estrutura multi‑turma desde o início.
- Módulos + cronograma + conteúdos antes/durante, com obrigatoriedade (admin + aluno). Migração da planilha.
  Portal público passa a ler a parte acadêmica do banco.
- **Taxonomia de temas (`topics`)** administrável — peça central que liga conteúdo, workflow, procedimento,
  dificuldade, recomendação e dashboard da coordenação.
- Biblioteca: conteúdos (vídeo no Bunny Stream, artigo, PDF, link), categorias, temas, busca textual, filtros,
  relacionados, progresso "iniciado/concluído".
- Início do aluno com próximo módulo, pendências, timeline, avisos, atalhos.
- **Meus casos**: registro rápido estruturado (caminho principal), procedimentos realizados, reflexões, temas de
  dificuldade, botão Smile Cloud.
- **IA opcional no registro**: "Descrever o que fiz" (sugere procedimento, quantidade, dentes, temas) e sugestão
  de temas para a dificuldade — sempre confirmada pelo aluno, com o sistema 100% funcional sem ela.
- **Mapa de tratamento** (kanban horizontal; reordenar; "realizada" oferece registrar procedimento).
- **Minha produção**: totais, distribuição por procedimento/categoria, evolução mensal, filtros, "pouca exposição"
  (comparação com a mediana da turma ou com referência do admin, se houver).
- **Recomendações** por consulta ao banco (temas confirmados + procedimento → biblioteca) após o registro e na Início.
- **Workflows**: motor + player + editor estruturado com mapa automático do grafo + publicação/versões;
  "explorar no workflow" a partir de temas. Admin cria e edita workflows completos sem código.
- Painel da coordenação: totais da turma, distribuição, evolução, dificuldades por tema, alunos com pouca
  produção, acesso a casos individuais (com identificador do paciente e registro de auditoria).
- Avisos. Painel admin simples para pessoa não técnica (D.1).

### MVP 2 — refinamento
- **Canvas visual drag‑and‑drop (React Flow)** para workflows.
- Produção da turma / ranking opcional com foco em diversidade (com limiar de participantes).
- Referências de exposição por procedimento configuradas pelo admin e visualização de lacunas mais rica.
- Tela de autorização explícita de acesso a casos (ex.: professor supervisor).
- IA reordenando recomendações e explicando "por que isto ajuda" (só com IDs vindos do banco).
- Histórico de trajetos no workflow (`workflow_runs`) e analytics de uso dos workflows.
- Exportação da própria produção (PDF/CSV) pelo aluno.
- Notificações por e‑mail (lembrete de pré‑módulo, avisos).
- Área de edição de logística do portal público usando o mesmo login (Supabase Auth).

### Versão futura
- Busca semântica / RAG sobre transcrições das aulas (`pgvector`).
- Transcrição automática das videoaulas e "ir para o trecho" nas recomendações.
- Índice de diversidade de experiência / pontuação composta.
- App instalável (PWA com registro offline do caso).
- Integração com o Smile Cloud por API (se existir e fizer sentido).
- Feedback do supervisor sobre o caso; portfólio do aluno ao final da especialização.
- Multi‑instituição (white‑label).

**Fora do MVP 1 de propósito:** canvas de arrastar, ranking, gamificação, notificações push, comentários/fórum,
app nativo, DRM, RAG.

---

## M. Plano de desenvolvimento (etapas pequenas e testáveis)

Cada etapa termina com algo que você **vê e testa** e aprova antes da próxima.

| # | Etapa | Você testa | Depende de |
|---|---|---|---|
| 1 | **Fundação** (detalhada em M.1) | Navegar no esqueleto do Portal do Aluno com a identidade Conexo, no celular e no desktop | — |
| 2 | **Login e papéis**: convite, senha, recuperação, MFA admin/coordenação, `profiles`, `cohorts`, `enrollments`, RLS base + **testes de isolamento**, telas admin de pessoas/turmas | Convidar um aluno de teste, entrar, trocar senha; tentar abrir `/admin` como aluno | Conta Supabase (institucional) |
| 3 | **Cronograma e módulos**: tabelas, migração da planilha, admin de módulos/programação, telas do aluno; **portal público passa a ler o banco** (views públicas) | Ver a grade real nos dois portais; editar um módulo no painel e ver a mudança nos dois | — |
| 4 | **Temas + Biblioteca**: `topics`, categorias, conteúdos, Bunny Stream (upload direto + player assinado), busca, filtros, progresso, vínculo com módulos | Subir uma aula, vinculá‑la a um módulo e a temas, assisti‑la como aluno no celular | Conta Bunny; **lista inicial de temas** |
| 5 | **Início do aluno** | "Teste dos 5 segundos" | — |
| 6 | **Meus casos** (estruturado): procedimentos (admin), registro rápido, lista, detalhe, reflexões, temas de dificuldade | **Cronometrar o registro no celular (< 1 min)** | **Taxonomia de procedimentos** (reunião com a coordenação clínica) |
| 7 | **Minha Produção**: a própria formação clínica do aluno a partir dos registros reais (casos, consultas, experiências, tratamentos concluídos, evolução, categorias → procedimento → etapas, mapa clínico, módulos, áreas para explorar com a biblioteca). Sem migração. | Conferir os números contra os próprios registros; filtros; Modo de simulação sem gravar nada | Etapa 6 |
| 8 | **Mapa de Tratamento / Planejamento do Caso** | Montar um plano de consultas, reordenar, marcar realizada | — |
| 9 | **Workflows Clínicos**: motor, player, editor estruturado + mapa, validação, versões, "explorar no workflow" | Montar sozinha o workflow "Alteração estética anterior" e usá‑lo como aluno | — |
| 10 | **Painel da Coordenação/Admin** + **revisão do painel inicial do Admin** (hoje com dados fictícios: substituir por números reais — alunos, módulos, biblioteca, avisos, pendências de cadastro) | Ver a turma de teste; conferir agregados × casos individuais; ver a auditoria; conferir que todos os números do painel inicial do Admin são reais | — |
| 11 | **IA do Conexo** — **será redesenhada antes da implementação**; não assume automaticamente o escopo da antiga "IA opcional no registro" (ver histórico abaixo) | A definir no redesenho | Redesenho aprovado; conta Anthropic (institucional) |
| 12 | **Infraestrutura, proteção de produção e preparação para lançamento** (inclui toda a antiga 11b, detalhada em M.3) | Restaurar um backup na homologação; ver o CI recusar um seed apontado para produção | Conta Backblaze B2; projeto de homologação; Supabase Pro |
| 13 | **Piloto real**: revisão de segurança, desempenho, acessibilidade, domínio, termo, 2–3 alunos reais por 2 semanas; restringir o link do Smile Cloud ao domínio oficial (pendência de 19/10/2026) | Uso real | Domínio; termo revisado (LGPD) |
| 14 | **Lançamento** MVP 1 → MVP 2 em etapas do mesmo tamanho | — | — |

**Roadmap reorganizado em 21/10/2026 (aprovado pela Maryah).** A tabela acima é a ordem vigente a partir da Etapa 7.
A numeração antiga fica abaixo **só como referência histórica** — as seções anteriores a esta data citam as etapas pelo
número antigo:

| Antiga | Nova | Observação |
|---|---|---|
| 7 · IA opcional no registro | 11 · IA do Conexo | Será redesenhada; o escopo antigo não é herdado automaticamente |
| 8 · Mapa de tratamento | 8 · Mapa de Tratamento / Planejamento do Caso | — |
| 9 · Produção + recomendações | 7 · Minha Produção | "Para você" na Início e recomendação logo após registrar ficam como pendência sem etapa |
| 10 · Workflows | 9 · Workflows Clínicos | — |
| 11 · Painel da coordenação | 10 · Painel da Coordenação/Admin | — |
| 11b · Proteção de produção e backups | 12 · Infraestrutura, proteção de produção e preparação para lançamento | Continua obrigatória antes dos alunos reais |
| 12 · Piloto | 13 · Piloto real | — |
| 13 · Lançamento | 14 · Lançamento | — |

<details><summary>Linhas antigas da tabela (histórico, até 21/10/2026)</summary>

| # | Etapa | Você testa | Depende de |
|---|---|---|---|
| 7 | **IA opcional no registro**: "Descrever o que fiz" + sugestão de temas, disjuntor, `ai_suggestions`, conjunto de avaliação | Descrever casos reais em texto e conferir sugestões; desligar a IA e ver que tudo continua funcionando | Conta Anthropic (institucional); ~50 descrições de exemplo |
| 8 | **Mapa de tratamento** | Montar um plano de 5 consultas, reordenar, marcar realizada | — |
| 9 | **Produção + recomendações** | Ver a produção mudar após registrar; ver recomendações coerentes | — |
| 10 | **Workflows**: motor, player, editor estruturado + mapa, validação, versões, "explorar no workflow" | Montar sozinha o workflow "Alteração estética anterior" e usá‑lo como aluno | — |
| 11 | **Painel da coordenação** + **revisão do painel inicial do Admin** (hoje com dados fictícios: substituir por números reais — alunos, módulos, biblioteca, avisos, pendências de cadastro) | Ver a turma de teste; conferir o que aparece em agregados × casos individuais; ver o registro de auditoria; abrir o Admin e conferir que todos os números do painel inicial são reais | — |
| 11b | **Proteção de produção e backups** (obrigatória, detalhada em M.3) | Restaurar um backup na homologação; ver o CI recusar um seed apontado para produção | Conta Backblaze B2; projeto de homologação; Supabase Pro |
| 12 | **Piloto**: revisão de segurança, desempenho, acessibilidade, domínio, termo, 2–3 alunos reais por 2 semanas; restringir o link do Smile Cloud ao domínio oficial (pendência de 19/10/2026) | Uso real | Domínio; termo revisado (LGPD) |
| 13 | **Lançamento MVP 1** → MVP 2 em etapas do mesmo tamanho | — | — |

</details>

**Prazo:** hoje é outubro de 2026 e a turma começa em fevereiro de 2027 (~4 meses). A estimativa de 3–4 meses
para o MVP 1 cabe, mas **sem folga**. Se apertar, a ordem acima já prioriza o que o aluno usa na primeira semana
(login, cronograma, biblioteca, Início, casos); workflows e painel da coordenação podem entrar nas primeiras
semanas de aula sem prejuízo, porque a produção ainda será pequena. Ver decisão aberta 9.

### M.3 Etapa obrigatória antes do go-live — **Proteção de produção e backups** (antiga 11b; hoje parte da Etapa 12)

Registrada em 07/10/2026. **Obrigatória antes de alimentar definitivamente o sistema e antes da entrada de
alunos reais** (entra entre a última etapa funcional e o Piloto, etapa 12). A estratégia já foi aprovada; só a
implementação foi adiada para não interromper o desenvolvimento.

**Regra vigente até lá (e depois dela):** não rodar testes, seeds, pré-cadastros, resets ou operações
destrutivas no Supabase de produção; não sobrescrever nem apagar dados já cadastrados; migrações necessárias
para continuar o desenvolvimento devem preservar os dados existentes. (Também registrada em `AGENTS.md`.)

**As 6 configurações que a Maryah faz pessoalmente (uma de cada vez, com o agente conduzindo):**

1. Criar o projeto Supabase de **homologação** (`portal-aluno-homologacao`, São Paulo, plano Free).
2. Criar o destino dos backups: conta **Backblaze B2** (10 GB grátis, sem cartão), bucket e chave de acesso.
3. Escolher a **frase-senha de criptografia** dos backups e guardá-la num gerenciador de senhas.
4. Cadastrar os **segredos no GitHub**: senhas do banco (produção e homologação), chave do B2, frase-senha.
5. Trocar os **tokens do Supabase**: token só de leitura para o uso diário do agente; token de escrita apenas
   no GitHub, para as migrações automáticas.
6. Apontar as variáveis do ambiente **Preview da Vercel** para a homologação.

**O que o agente implementa nessa etapa (automático, sem procedimento manual no dia a dia):**
- Marcador de ambiente no banco: seeds e testes recusam rodar em produção.
- Verificação no CI que bloqueia migração destrutiva sem marcador de autorização explícita.
- Congelamento das migrações já aplicadas (arquivo aplicado não pode ser editado).
- Homologação para testes, seeds e previews.
- Histórico completo (perfis, matrículas, aceites), além do `change_log` já existente.
- Lixeira de arquivos por 30 dias.
- Separação de acesso: leitura no dia a dia, escrita só pelo fluxo automatizado.
- Backup diário criptografado do banco e dos arquivos (storage) no B2.
- Backup automático antes de cada migração.
- Teste periódico de restauração.
- **Supabase Pro obrigatório antes dos alunos reais** (durante o desenvolvimento, Free).

### M.1 Escopo da ETAPA 1 — Fundação

**Objetivo:** deixar pronta a base sobre a qual todas as outras etapas são construídas — estrutura do código, banco
versionado, identidade visual e navegação — **sem login e sem dados reais ainda**.

**Inclui:**
1. **Reorganização do repositório** em workspaces (npm):
   - `apps/publico` — o portal público atual, **movido sem mudança de comportamento** (todos os testes atuais
     continuam passando; nenhuma mudança visual nesta etapa);
   - `apps/aluno` — novo app Next.js do Portal do Aluno (TypeScript estrito);
   - `packages/ui` — design system Conexo;
   - `packages/db` — estrutura do Supabase: pasta de migrações versionadas, primeira migração (extensões
     `unaccent`/`pg_trgm`, configurações base), geração de tipos, clientes de servidor/navegador;
   - configuração compartilhada de TypeScript/ESLint.
2. **Design system Conexo** (`packages/ui`): tokens de cor (#CA2C2C, #141414, neutros), modo claro (modo escuro
   preparado, ajustado depois), Raleway via `next/font`, fonte de números (substituta gratuita até a licença da
   Gilroy), espaçamentos, raios, filete vermelho e numeração de seção do manual. Componentes base: botão, cartão,
   cabeçalho de página, etiqueta (Obrigatório/Recomendado/Complementar), número/indicador, timeline de módulos,
   estado vazio, campo de formulário, navegação.
3. **Esqueleto do Portal do Aluno**: navegação definitiva (barra inferior no celular, lateral no desktop) e
   **todas as rotas do sitemap (B)** criadas como páginas com estado vazio desenhado ("Em breve: …"); layout do
   painel `/admin` e `/coordenacao` com seus menus.
4. **Protótipo visual da Início** com dados fictícios (próximo módulo, timeline 01 ✓ → 02 ✓ → 03 PRÓXIMO, pendências,
   atalhos) — para validar a direção visual antes de construir as telas reais.
5. **Página `/design`**: catálogo vivo do design system (cores, tipografia, componentes).
6. **Qualidade e segurança base**: CI no GitHub (lint, tipos, testes e build dos dois apps a cada push),
   `noindex` em todo o Portal do Aluno, cabeçalhos de segurança, `.env.example`, README atualizado, rota
   `/api/saude` que confirma a conexão com o banco.

**Não inclui:** login, tabelas de domínio (turmas, casos, conteúdos…), dados reais, IA, vídeo.

**Infraestrutura na Etapa 1:** o banco roda localmente (Supabase CLI) e no CI; **não é preciso nenhuma conta
paga**. Para você ver no celular:
- se as contas institucionais da Vercel/Supabase já existirem → link de prévia na Vercel, protegido;
- se ainda não → publico uma **prévia navegável privada** (como foi feito com o portal público) e as contas
  entram na Etapa 2.

### M.2 O que você conseguirá ver e testar ao final da Etapa 1
1. **Portal do Aluno (esqueleto)** no celular e no desktop, com a identidade Conexo: navegar por Início,
   Especialização, Aprender, Pensar, Clínica e Perfil; todas as telas existem, vazias e bem acabadas.
2. **A Início com dados fictícios**: próximo módulo, timeline, pendências e atalhos — para aprovar o visual
   (espaçamento, tipografia, uso do vermelho) antes das telas reais.
3. **O painel `/admin`** com o menu definitivo (Turmas, Pessoas, Módulos, Biblioteca, Temas, Procedimentos,
   Workflows, Avisos, Produção) — para validar a organização do painel que você vai operar.
4. **A página `/design`** com cores, fontes e componentes lado a lado.
5. **O portal público funcionando exatamente como hoje**, agora dentro da nova estrutura.
6. **(Técnico)** CI verde no GitHub; banco local subindo com a primeira migração; `/api/saude` respondendo.

Critério de aprovação da Etapa 1: você aprova navegação, organização dos menus e direção visual. Mudanças nessas
três coisas são baratas agora e caras depois.

---

## O. Identidade visual — marca Conexo (Clavijo & Ottoboni)

Fonte: manual "ID Conexo" — páginas de logo, cores (03) e tipografia (04) enviadas em imagem. **Preliminar:** o guia
completo será enviado separadamente; esta seção será revisada quando chegar.

### O.1 Cores
| Token | Valor | Uso no portal |
|---|---|---|
| `--brand` | **#CA2C2C** (RGB 202 44 44 · CMYK 14 93 85 4) | Destaques pontuais: item ativo da navegação, botão principal, marcador "próximo módulo" na timeline, filetes como os do manual. **Nunca em grandes áreas.** |
| `--ink` | **#141414** (RGB 20 19 20 · CMYK 78 69 61 87) | Texto, títulos, ícones, fundo do modo escuro. |
| neutros | branco, off-white e 4–5 cinzas derivados de `#141414` | Fundos, cartões, bordas finas — é o que dá o "espaço visual" pedido na seção 24. |

O manual já aponta para o visual que a especificação pede: fundo branco, preto, vermelho em filetes finos e
números de seção, muito respiro. O portal segue a mesma gramática.

**Cuidados técnicos:**
- **Contraste:** #CA2C2C sobre branco tem contraste ≈ 5,3:1 → passa em AA para texto normal. Sobre #141414 fica
  ≈ 3,5:1 → no modo escuro o vermelho só em elementos grandes, ou um tom ajustado (mais claro) só para essa
  versão. Validaremos cada combinação no design system.
- **Vermelho não pode significar "erro"** aqui. Como é a cor da marca e a especificação pede linguagem **não
  punitiva** nas lacunas de experiência, a produção e as lacunas **não usam vermelho** (barras em preto/cinza,
  destaque em vermelho só para "você está aqui"). Erros de formulário usam ícone + texto, e o tom do vermelho de
  erro é separado do vermelho de marca.
- Os status (planejada/realizada, obrigatório/recomendado) usam **forma e texto** (ponto cheio/vazado, rótulo), não
  novas cores — sem excesso de cores, como pede a especificação.

### O.2 Tipografia
| Papel | Fonte (manual) | Observação |
|---|---|---|
| Títulos e texto | **Raleway** | Gratuita (Google Fonts), auto‑hospedada via `next/font`. Usar pesos 300–700; títulos em peso médio/leve, como no manual ("tipografia", "cores"). |
| Números | **Gilroy** | **Fonte comercial** — precisa de licença web. Ótima para o portal: datas, horários, contadores de produção, número do módulo. |

Detalhe importante: a Raleway desenha os números com **algarismos de estilo antigo** (alturas desiguais,
"123456789" que descem da linha). O manual resolve isso usando Gilroy para números — e nós faremos o mesmo em
todo número do portal (datas, totais, gráficos). Se não houver licença da Gilroy, alternativas gratuitas com
desenho geométrico parecido: **Plus Jakarta Sans** ou **Outfit** só para números, ou Raleway com a opção
tipográfica `lnum` (algarismos alinhados), que resolve a altura mas mantém o desenho da Raleway.

### O.3 Logo
- Cabeçalho: versão horizontal **"conexo. CLAVIJO & OTTOBONI"** no desktop; no celular, a versão reduzida
  ("conexo." ou só o bloco vermelho "co"), respeitando a redução máxima indicada no manual (página 10).
- Ícone do navegador/aplicativo: o bloco vermelho com "co" branco.
- Preciso do logo em **SVG** — PNG/JPG perdem qualidade em telas de alta resolução.

### O.4 Linguagem visual aplicada — "Conexo / Dark Glass" (aprovada em 06/10/2026; substitui a versão clara)
- **Interface escura**: fundo #090909, superfícies #121212/#181818, texto quase branco, cinzas para hierarquia.
  Vermelho Conexo como assinatura: estado ativo, seleção, progresso, ponto de luz, ação primária (uma por área),
  caminho percorrido no workflow. Texto vermelho usa `--signal` (#F0625E), que passa AA sobre o fundo escuro.
- **Vidro com função**: `.glass` (cards principais, casos, nós do workflow, painéis, player), `.glass-strong`
  (navegação, barras fixas, diálogos), `.is-selected` (selecionado/atual). Leitura longa, formulários e tabelas
  ficam opacos. Com "reduzir transparência" no sistema ou sem suporte a blur, tudo vira superfície opaca.
- **Escala**: números e títulos grandes e leves; informação secundária pequena; muito espaço negativo.
- **Microinterações** silenciosas (140–220 ms): hover, seleção, expansão; respeita "reduzir movimento".
- Tokens em `packages/ui/src/styles.css`; catálogo vivo em `/design`. O portal público adota os mesmos tokens numa
  etapa posterior.

---

## Q. Ciclo de vida do conteúdo institucional (aprovado em 06/10/2026)

Regra geral do painel: **a coordenação altera livremente antes de o aluno ver**, e nada é apagado por padrão.

| Estado | Para o aluno | Para o admin |
|---|---|---|
| **Rascunho** | invisível | editável; pode pré-visualizar como aluno |
| **Publicado** | visível | continua editável; mudanças com impacto pedem confirmação |
| **Arquivado** | invisível (sai de listas, recomendações e vínculos) | histórico preservado; pode restaurar como rascunho |

**Onde se aplica:** workflows, módulos (e sua programação), aulas/videoaulas, conteúdos da biblioteca (artigos, livros,
PDFs, links), materiais necessários do módulo e avisos.

**Modelo de dados.** Cada tabela institucional ganha `status (rascunho|publicado|arquivado)`, `published_at`,
`archived_at`, `updated_by`. Toda política RLS de leitura do aluno exige `status = 'publicado'` (e, para avisos,
estar dentro do período). Exclusão definitiva não existe na interface; só o admin, por rotina específica, e
registrada em `audit_log`.
- **Workflows:** versão publicada imutável + rascunho de edição (`workflow_versions`, G.5). "Publicar alterações"
  cria nova versão; quem está no meio continua na anterior.
- **Módulos, aulas, conteúdos, materiais, avisos:** edição direta do registro publicado, com
  **rascunho de alterações** quando a mudança tem impacto: a edição fica em `pending_changes jsonb` até ser publicada,
  para o aluno não ver uma alteração pela metade.

**Pré-visualizar como aluno.** Renderiza **o mesmo componente** da tela do aluno (ex.: `ModuleView`, `LessonView`,
player do workflow) com os dados do rascunho, dentro de uma moldura de pré-visualização no admin. Não existe uma
"versão parecida" para pré-visualização.

**Confirmação de impacto.** Antes de aplicar, o sistema lista o que muda para quem, por exemplo:
- datas de módulo publicado → "o cronograma de N alunos muda"; oferece publicar um aviso para a turma;
- conteúdo que passa a obrigatório → "entra nas pendências de preparação";
- arquivar conteúdo vinculado a módulos/workflows → lista onde ele aparece;
- nova versão de workflow → alunos em andamento terminam na versão anterior.

**Na prévia da Etapa 1** isso já aparece em: Admin › Módulos (lista por estado, editor, pré-visualização de rascunho,
confirmação), Admin › Aulas e conteúdos (lista por estado, pré-visualização de rascunho), Admin › Avisos (lista por
estado com "como o aluno vê") e Admin › Workflows (barra de publicação e confirmação de nova versão).

---

## R. Marco — ETAPA 1 APROVADA · CONEXO DARK GLASS (06/10/2026)

A Etapa 1 (fundação + protótipo navegável) está aprovada. **CONEXO / DARK GLASS é a referência visual oficial** do
Portal do Aluno. Novas telas e componentes nascem do design system atual (`packages/ui`, catálogo em `/design`);
mudanças estruturais de linguagem visual só com necessidade justificada.

**Princípios congelados**
- canvas predominantemente preto; branco e cinza para hierarquia;
- vermelho Conexo com parcimônia (ativo, seleção, progresso, ação primária, caminho do workflow);
- vidro apenas onde cria profundidade/hierarquia; leitura e formulários opacos;
- evitar excesso de cards e qualquer aparência de plataforma EAD;
- fotografia clínica como elemento importante em Meus casos;
- interface silenciosa, tecnológica e clínica;
- Admin mais funcional, dentro do mesmo sistema visual.

**Requisitos aprovados para as próximas etapas** (já desenhados no protótipo)
foto de capa do caso (armazenamento privado, E.5.1) · atalho para o Smile Cloud · Rascunho → Pré-visualizar como
aluno → Publicar → Arquivar (Q) · calendário mensal · materiais necessários no módulo · biblioteca de aulas ·
workflow clínico · mapa horizontal de tratamento · produção clínica do aluno.

Checkpoint no repositório: commit "ETAPA 1 APROVADA — CONEXO DARK GLASS" (0a722a2).

---

## S. Ambiente da Etapa 2 — estado da configuração (06/10/2026)

Registro para retomar o trabalho em qualquer sessão. **Nenhum segredo aqui.**

| Item | Estado |
|---|---|
| Supabase | Organização Conexo, projeto `portal-aluno`, região São Paulo. Project ref `xzwdnanssqkrxkyntwes` (público). Novos cadastros desativados. |
| Token de acesso | Granular, escopo só da organização Conexo, ~30 dias. Permissões: Project (leitura), Database → Database e Migrations (escrita), Auth (escrita); todo o resto **None**. Revogar ao fim da Etapa 2. |
| Vercel | Team **Conexo** (Hobby — passar a Pro antes de alunos reais). Projeto `portal-aluno`, Root Directory `apps/aluno`, produção em https://portal-aluno-kappa.vercel.app. Variáveis: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (Sensitive). A secret key exposta em captura de tela foi revogada e substituída. |
| GitHub | Branch padrão do repositório: `claude/upbeat-bohr-8heral` (contém todo o histórico anterior). |
| Domínio / Resend | Ainda sem domínio; será registrado no Registro.br (CPF de Thiago). Até lá, e-mails de teste pelo SMTP padrão do Supabase; Resend em subdomínio (`portal.<dominio>`) antes de convidar alunos reais. |
| Ambiente Claude | Rede *Custom*: `api.supabase.com`, `*.supabase.co`, `*.vercel.app` + padrões. Token do Supabase como **segredo de rede** (Bearer, host `api.supabase.com`, prefixo `/v1/projects/xzwdnanssqkrxkyntwes/`) — o agente usa sem ver o valor. Variável `SUPABASE_PROJECT_REF`. Segredos só valem em sessões iniciadas depois de salvos. |
| Pendente (pré‑existente) | `apps/publico/fixtures/preview/{MATERIAIS_POR_MODULO,ESTOQUE,EQUIPAMENTOS}.csv` nunca foram commitados → testes do portal público falham no CI. Recriar (planilhas reais ou exemplos mínimos). |

**Token (atualizado 07/10/2026):** recriado com Project → Read, Database → Database **Read-write**, Database →
Migrations Read-write, Auth Read-write; todo o resto None. (Sem *Database Read‑write* a API recusa consultas SQL
com `missing database_read`.) Conexão verificada com `select 1`.

**Etapa 2 · Parte 1 — pessoas e acesso (aplicada em 07/10/2026, aguardando aprovação)**
- Migrações aplicadas no Supabase e registradas com a mesma versão dos arquivos: `20261006120000_base`
  (Etapa 1, ainda não aplicada no remoto) e `20261007120000_pessoas_e_acesso`.
- Tabelas: `cohorts`, `profiles`, `enrollments`, `terms_versions`, `terms_acceptances`, todas com RLS.
  Dados iniciais: turma "Especialização Conexo | Turma 2027" (01/02/2027–31/07/2029) e termo `0.1-provisorio`.
- Testes de isolamento em `packages/db/tests/` (27 casos), rodando no CI (`npm run db:test`) e no Supabase
  (transação desfeita, sem resíduo).

**Etapa 2 · Parte 2 — login e convites (aprovada em 07/10/2026; 2FA removido depois, ver abaixo)**
- Migração `20261007130000_login_e_2fa`: poderes de admin e coordenação **só com sessão 2FA (aal2)**, também no
  banco; `admin_people()` e `admin_reset_mfa()` (só admin com 2FA); `bootstrap_first_admin(email)` (só o dono do
  banco, só enquanto não houver admin); `my_mfa_enrolled()`.
- Telas: `/entrar`, `/esqueci-senha`, `/auth/confirmar` (links com token_hash), `/auth/retorno` (links no formato
  padrão do Supabase), `/definir-senha`, `/seguranca/2fa`, `/seguranca/2fa/configurar`, `/termo`; painel
  `/admin/alunos` e `/admin/equipe` (convite por e-mail ou link, novo link, reenviar, redefinir 2FA).
- Sessão em cookies httpOnly + SameSite=Lax (+ Secure em produção); login sempre no servidor.
- Auth do projeto (API de gerenciamento): site `https://portal-aluno-kappa.vercel.app/auth/retorno`, redirecionamentos
  permitidos para esse domínio e `localhost:3001`, senha ≥ 10 com letras e números, links válidos por 24 h,
  autocadastro desligado, TOTP desligado (desde 07/10/2026).
- **Limites do plano gratuito sem SMTP próprio:** e-mails com o texto padrão do Supabase (em inglês) e no máximo
  **2 e-mails por hora**; modelos em português prontos em `packages/db/supabase/templates/` entram com o Resend.
  Proteção contra senhas vazadas (HaveIBeenPwned) exige plano Pro. Até lá, convites preferencialmente por
  **"Gerar link para enviar por mensagem"**.
- Ambiente local completo: `npx supabase start` em `packages/db` (config em `supabase/config.toml`, e-mails no
  Mailpit). Testes de banco: 43 casos (27 + 16) no CI e no Supabase.

**Primeiro admin (uma vez):** 1) no painel do Supabase, *Authentication → Users → Invite user* com o e-mail da
pessoa; 2) ela abre o e-mail, cria a senha e aceita o termo; 3) executar
`select public.bootstrap_first_admin('email@...');` (SQL Editor ou API de gerenciamento). A partir daí, papéis só
pelo painel.

**Remoção do 2FA (07/10/2026)** — migração `20261008110000_sem_2fa`: `is_admin()`, `coordinates()` e
`can_view_profile()` voltam a depender só do papel e da matrícula (sem exigir sessão aal2); `admin_people()` sem a
coluna de 2FA; removidas `has_mfa()`, `my_mfa_enrolled()` e `admin_reset_mfa()`; fatores existentes apagados.
TOTP desligado no Auth. App: removidas as telas `/seguranca/2fa` e `/seguranca/2fa/configurar`, o botão de ativar
2FA no Perfil, a coluna e o "Redefinir 2FA" no painel de pessoas. RLS, isolamento entre turmas, papéis protegidos,
último admin protegido, rotas e sessão httpOnly continuam iguais.

**Etapa 2 · Parte 3 — turmas, cronograma e módulos (aplicada em 07/10/2026, aguardando aprovação)**
- Migração `20261008120000_turmas_modulos`: `faculty` (docentes e equipe, compartilhados entre turmas), `modules`,
  `module_days` (N dias por módulo), `module_sessions` (programação por turno, horário opcional, tipo),
  `session_faculty` (vários professores, "a confirmar"), `module_staff` (equipe; visível ou interna),
  `module_internal_notes` (só admin/coordenação), `module_materials` + `material_checks`, `module_deliverables`,
  `module_resources` (link/arquivo/texto, fase, obrigatoriedade, liberação por data), `cohort_events`,
  `change_log` (histórico "de → para" com autor), `copy_cohort_structure()`; bucket privado `module-files`.
- Aluno vê só módulos publicados da turma em que está matriculado (turma encerrada continua visível); coordenação
  lê tudo da própria turma; só admin grava. Módulo publicado não se exclui (arquiva).
- Pré-cadastro (`packages/db/seeds/turma-2027.sql`, executado uma vez): 30 módulos publicados ("Módulo N"),
  90 dias, 58 atividades, 18 docentes/equipe com os nomes do material; observações da planilha em observações
  internas; nomes ambíguos preservados.
- Testes de banco: 63 casos (27 + 13 + 23) no CI e no Supabase.

**Ajustes na gestão de pessoas e equipe (07/10/2026)** — migração `20261008130000_gestao_pessoas`:
- **Excluir pessoa (login):** sem histórico (nunca entrou, sem aceite, sem alterações, sem vínculo de docente) → conta
  apagada no Auth; com histórico → **acesso desativado** (`profiles.deactivated_at` + bloqueio no Auth): perde na hora
  admin/coordenação/turma (as funções de permissão exigem conta ativa), perfil e histórico ficam; "Reativar acesso"
  desfaz. Só admin desativa/reativa; o último admin ativo não pode ser desativado; ninguém exclui a própria conta.
- **Excluir docente/equipe (sem login):** sem vínculo com atividades ou equipes de módulo → excluído; com vínculo →
  inativo (sai das listas de escolha, continua onde já estava). As chaves estrangeiras impedem apagar vínculos.
- **Reenviar acesso:** quem ainda não entrou → novo convite; quem já tem senha → link de nova senha (recuperação),
  sem criar conta. Link para copiar (WhatsApp) ou envio por e-mail. Painel "Abrir" em Alunos e em Docentes e
  coordenação.
- Testes de banco: 78 casos (27 + 13 + 23 + 15).

**Regra de dados de produção (07/10/2026):** a partir daqui, nada de testes, seeds, pré-cadastros, resets ou
operações destrutivas no Supabase de produção; dados já cadastrados não são sobrescritos nem apagados; migrações
novas preservam os dados existentes. Os 78 testes de banco e os E2E rodam só no ambiente local e no CI. A etapa
**"Proteção de produção e backups"** (seção M.3) é obrigatória antes do go-live.

**Etapa 3 · Parte A — portal público lendo o banco (aplicada em 08/10/2026; concluída)**
- Decisão: o **Admin do Portal do Aluno é a única fonte** de cronograma, módulos e professores. O portal público
  (`apps/publico`) só consulta; a área `/coordenacao` dele edita apenas materiais, estoque e equipamentos (planilha).
- Migração `20261009120000_portal_publico` (só aditiva): `cohorts.show_on_public` (padrão desmarcado; no máximo uma
  turma, por índice único) e três visões com lista fechada de colunas — `public_modules` (número, título, tema,
  descrição, datas, equipe visível), `public_schedule` (data, dia do módulo, turno, horário, atividade, descrição,
  tipo, professores, "a confirmar"), `public_teachers` (nome de exibição, tratamento, especialidade, minibio). Filtros:
  turma marcada, módulos publicados, equipe visível. O visitante (anon) só lê essas visões; tabelas fechadas.
- Nunca expostos: alunos, perfis, e-mails, matrículas, termos, observações internas (módulo e dias), equipe interna,
  histórico, entregas, recursos, arquivos, local, carga horária, preparo, nome completo e vínculo docente↔conta.
- Admin: bloco "Portal público" em `/admin/turmas/[id]` (caixa "Exibir no portal público"; marcar uma turma
  desmarca a anterior); lista de turmas indica qual está no portal; avisos "aparece também no portal público".
- Portal público: lê as visões pela API REST com a chave **pública** (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
  obrigatórias em produção; a secreta é recusada). Cache de 60 s: mudanças do Admin aparecem em até ~1 minuto.
  Abas MÓDULOS, AULAS e PROFESSORES da planilha não são mais lidas (nada apagado; a coluna E-mail de PROFESSORES
  ainda libera o login da área de logística).
- Testes: banco 96 (78 + 18 novos), local e CI; portal público 14 novos (as 10 falhas pré‑existentes por falta dos
  CSVs de prévia continuam); E2E local 28/28 (Admin → portal público) + regressões 48/48, 58/58, 26/26.
- Produção: migração aplicada; conferido só por leitura que nenhum dado existente mudou e que as visões estão vazias
  até a turma ser marcada.
- **Publicação adiada (decisão de 08/10/2026):** o portal público nunca foi publicado na Vercel (o time Conexo só tem
  o projeto `portal-aluno`). Fica para depois: criar o projeto na Vercel, configurar a planilha (conta de serviço e
  login Google) e só então marcar a Turma 2027. Até lá a caixa "Exibir no portal público" continua desmarcada.

**Etapa 4 · Parte 1 — Temas e Biblioteca (aplicada em 12/10/2026, aguardando aprovação)**
- Decisões (Maryah): progresso individual visível para admin e coordenação da turma; conteúdo novo para todas as
  turmas por padrão (com restrição opcional); PDFs: ver e baixar; vídeo concluído aos 90% e marca d'água com o e-mail
  (Parte 2); aulas já gravadas tratadas depois.
- Migração `20261010120000_biblioteca` (só aditiva): `categories` (áreas), `topics` (temas, sinônimos, arquivar,
  juntar), `topic_notes` (origem; só admin/coordenação), `contents`, `content_topics`, `content_faculty`,
  `content_attachments`, `content_cohorts` (vazio = todas as turmas), `module_contents`, `content_progress`,
  `content_search` (busca em português, sem acento, por título, temas+sinônimos, professores, área, descrição e
  referência); `merge_topics()`; bucket privado `library-files`; coluna nova `change_log.content_id`. Publicado não se
  exclui (arquiva); rascunho nunca publicado pode ser excluído. Vídeo: campos prontos, envio na Parte 2 (Bunny).
- Migração `20261010120100_taxonomia_inicial` (só inclusão, autorizada): 7 áreas e 27 temas aprovados, com
  sinônimos e origem. Pendente: "inteligência" (M1). Não cadastrados: Lu do Ateliê Oral, Mock-up, Cimentação adesiva,
  Restaurações provisórias, Seleção de cor, área Periodontia.
- Aluno: `/biblioteca` (busca, área, tema, tipo, professor, módulo, situação; faixas Continuar, Para o próximo
  módulo, Novidades), `/biblioteca/[conteúdo]` (abrir/baixar PDF por link temporário, link externo, materiais
  complementares, referência, temas, módulos e relacionados, marcar como concluído), `/biblioteca/temas` e
  `/biblioteca/temas/[tema]`; no módulo, os conteúdos ligados aparecem em Antes / Durante e depois.
- Admin: `/admin/temas` (áreas e temas: criar, editar, sinônimos, origem, arquivar, juntar), `/admin/conteudos`
  (lista por situação, novo, editor com dados, arquivo, temas, professores, materiais, turmas, módulos, publicar,
  arquivar, pré-visualizar, histórico) e bloco "Biblioteca" no editor do módulo.
- Testes: banco 132 (96 + 36 novos) local e CI; unitários 31 (24 + 7); E2E local 51/51 + regressões 48/48, 58/58,
  26/26; build com e sem Supabase.
- Produção: as duas migrações aplicadas; conferido só por leitura que turmas, módulos, dias, atividades, docentes,
  perfis, termos, observações e o histórico anterior ficaram idênticos. 0 conteúdos (nada de teste em produção).

**Etapa 4 · Parte 2 — vídeos (aprovada em 13/10/2026, validada em modo simulado)**
- Referência: a plataforma usada como guia pela Maryah (comunidade Smooth+) também usa Bunny Stream.
- Custos combinados: desenvolvimento ≈ US$ 0–1/mês; com alunos ≈ US$ 52–66/mês no total (Supabase Pro 25 + Vercel Pro
  20 + Bunny 7–21). Conferir tabelas oficiais antes de contratar.
- Camada única `apps/aluno/src/lib/video/bunny.ts` (trocar de provedor = trocar este arquivo): cria o vídeo, assina o
  envio TUS (SHA256 library+apiKey+expires+videoId), consulta situação/duração/capa e assina o player
  (SHA256 tokenKey+videoId+expires, validade 4 h). Chaves só no servidor.
- Admin: bloco "Vídeo" no editor — envio direto do navegador ao Bunny (TUS, retoma se cair, barra de progresso),
  situação atualizada sozinha (consulta a cada 10 s e ao abrir o painel), capa e duração automáticas; trocar vídeo
  mantém o antigo guardado no Bunny (nada é apagado). Sem webhook: nenhuma chave secreta de banco no servidor.
- Aluno: player do Bunny com link assinado, marca d'água com o e-mail (muda de canto a cada 25 s; tela cheia do quadro
  inteiro para a marca continuar visível), "continua de onde você parou", progresso salvo a cada ~15 s/pausa/fim,
  concluído aos 90% (rever não desfaz). Sem player enquanto o vídeo processa.
- CSP: libera só o player (`iframe.mediadelivery.net`), o envio (`video.bunnycdn.com`) e as capas (`*.b-cdn.net`).
- Banco de produção: sem migração e sem alteração de dados (campos já criados na Parte 1). Código: publicado no portal
  de produção pela publicação automática da Vercel; fica inativo até as chaves do Bunny serem cadastradas (o Admin mostra
  "Bunny ainda não configurado").
- Testes: unitários 38 (31 + 7: assinaturas conforme a documentação, situação, regra dos 90%); E2E com Bunny simulado
  que confere as mesmas assinaturas: 21/21 (duas rodadas) + biblioteca 51/51 + regressões 48/48, 58/58, 26/26.
- Pendente (Maryah, guiado): conta Bunny (teste grátis), bibliotecas `portal-aluno-teste` e `portal-aluno`,
  "Embed view token authentication" e domínios permitidos, chaves como segredo (teste no ambiente do agente + liberar
  na rede `video.bunnycdn.com` e `*.mediadelivery.net`; produção só na Vercel); depois teste real com um vídeo curto.

- Decisão (13/10/2026): conta, bibliotecas, chaves e teste com vídeo real ficam para perto da entrada dos conteúdos
  reais (para não iniciar o teste grátis antes da hora). **A primeira turma começa em fevereiro de 2027**; novembro de
  2026 é só prazo interno de preparação.

**Etapa 4 · Parte 3 — acompanhamento do progresso (aprovada em 13/10/2026)**
- Admin: "Acompanhamento → Progresso na biblioteca" (`/admin/acompanhamento`), todas as turmas. Coordenação:
  `/coordenacao/biblioteca` (card na visão da turma), só a(s) turma(s) que coordena. Mesma tela para os dois.
- Visão da turma: alunos ativos, conteúdos disponíveis (publicados, liberados, para a turma), conclusão média,
  obrigatórios por módulo (quantos concluíram todos; módulo em andamento/próximo em destaque), tabela por aluno
  (concluídos, em andamento, obrigatórios do módulo em foco, última atividade) e por conteúdo (concluíram, assistindo,
  não começaram). Detalhe de um aluno (por módulo, com obrigatoriedade) e de um conteúdo (situação de cada aluno).
  Planilha CSV (Excel em português; proteção contra fórmulas). Atalho no editor do conteúdo.
- Turma padrão: a em andamento hoje; senão a próxima a começar.
- Sem migração: as regras de acesso da Parte 1 já limitavam a coordenação à própria turma. Testes de banco +2.
- Testes: banco 134; unitários 44 (+6 do cálculo e da planilha); E2E acompanhamento 21/21 + vídeo 21/21 +
  biblioteca 51/51 + regressões 48/48, 58/58, 26/26 (todos fora da produção).
- Banco de produção: sem migração e sem alteração de dados. Código: publicado no portal de produção pela publicação
  automática da Vercel (branch `claude/upbeat-bohr-8heral`).

### Marco — ETAPA 4 (TEMAS E BIBLIOTECA) CONCLUÍDA (13/10/2026)

Aprovada pela Maryah em 13/10/2026. Estado final, separando **código publicado** de **banco de produção**:

| Parte | Código no portal de produção | Banco de produção |
|---|---|---|
| 1 · Temas e biblioteca | Publicado e em uso | Migrações `20261010120000_biblioteca` e `20261010120100_taxonomia_inicial` aplicadas (só aditivas); 7 áreas e 27 temas; 0 conteúdos (nada de teste em produção) |
| 2 · Vídeos (Bunny) | Publicado, **inativo** até as chaves do Bunny serem cadastradas | Sem migração, sem alteração |
| 3 · Acompanhamento | Publicado e em uso (Admin e coordenação) | Sem migração, sem alteração |

- Verificação da publicação (13/10/2026): o portal em produção responde com a política de segurança nova da Parte 2
  (`frame-src iframe.mediadelivery.net`, `connect-src video.bunnycdn.com`) e o `/api/saude` informa o banco na versão
  `20261010120100_taxonomia_inicial`. Conferência definitiva do último envio: card do projeto `portal-aluno` na Vercel.
- Pendências conscientes (não bloqueiam): conta Bunny real, bibliotecas, chaves e teste com vídeo real — perto da entrada
  dos conteúdos reais; tema "inteligência" (M1) pendente de esclarecimento; aulas já gravadas (envio em lote) a tratar.
- Testes ao fechar: banco 134 · unitários 44 · E2E local: biblioteca 51, vídeo 21 (Bunny simulado), acompanhamento 21,
  regressões 48/58/26 — todos fora da produção.

### Etapa 5 · Parte 1 — Início real do aluno (13/10/2026)

Proposta da Etapa 5 aprovada em 13/10/2026. Decisões: (1) coordenação publica avisos só para a própria turma; admin
para qualquer turma ou todas; (2) "Entendi" só para avisos comuns, importantes ficam até a data final; (3) blocos
fictícios "Para você" e "Clínica" saem da Início e só voltam nas etapas deles; (4) entregas: só o prazo, sem ação de
"entregue"; (5) próximas atividades: 30 dias, no máximo 5; (6) o próximo módulo aparece sempre; pendências de preparação
só nos 30 dias anteriores ao módulo (ou durante), sem sensação de atraso antes disso.

Parte 1 (sem banco novo, **sem migração; banco de produção não alterado**):
- Regras puras em `apps/aluno/src/lib/home/model.ts` (momento da turma, janela de 30 dias, pendências, agenda,
  "depois do módulo", obrigatórios até aqui) e montagem em `lib/home/load.ts`. A Início não importa mais nada de `@/demo`.
- Ordem: saudação → boas-vindas (antes do início da turma) ou "Especialização concluída" (turma encerrada) → próximo
  módulo (nome, data, contagem; durante o módulo, "Hoje é o dia X de Y" e o dia destacado) → O que fazer agora →
  Preparação (só na janela; biblioteca + recursos do módulo) → Depois do módulo (até 30 dias após o fim) → Próximas
  atividades → Continuar (conteúdos iniciados) → Sua especialização (régua, módulos e obrigatórios da biblioteca).
- Fora da janela, "O que fazer agora" mostra só prazos da turma que vencem em até 14 dias; sem nada, uma mensagem calma
  com a data em que a preparação passa a aparecer.
- Pré-visualização do admin: Admin → Turma → "Pré-visualizar" abre `/?turma=<id>&data=AAAA-MM-DD`, com faixa de aviso;
  só leitura (usa o progresso de quem está vendo). Para alunos e coordenação os parâmetros são ignorados.
- Obrigatórios "até agora" conforme o momento de cada módulo (ajuste pedido em 13/10/2026), para o aluno nunca
  aparecer devendo o que ainda não deveria ter feito: módulo concluído → Antes, Durante e Depois; em andamento → Antes e
  Durante; próximo módulo → só Antes, e só dentro da janela de 30 dias; módulos futuros não contam. Fora da janela, sem
  nada a contar, a contagem não aparece.
- Aviso de protótipo (ajuste pedido em 13/10/2026): a faixa global "Prévia · dados fictícios" só aparece no modo sem
  Supabase (quando tudo é fictício). Com banco, as áreas reais não têm faixa; as telas ainda fictícias mostram no topo
  "Protótipo · esta tela ainda usa dados fictícios — a versão real chega na Etapa N": Casos (lista, detalhe, novo) →
  Etapa 6; Produção → Etapa 9; Workflows (aluno e Admin) → Etapa 10; Admin → Avisos → Etapa 5 · Parte 2; painel
  inicial do Admin (sem etapa definida). Componente `components/shell/PrototypeNotice.tsx`.
- Testes (todos fora da produção): unitários 59 (15 novos) · E2E local `home` 41 (antes do início, fora/dentro da
  janela, durante o módulo, depois do módulo, turma encerrada, sem turma, rascunhos invisíveis, contagem de obrigatórios
  por momento, faixa só nas telas fictícias, prévia do admin) · regressões fluxos 48, parte3 58 (verificação da Início
  atualizada para a regra dos 30 dias), gestão 26, biblioteca 51, acompanhamento 21 · build com e sem Supabase.

**Parte 1 aprovada e concluída em 13/10/2026.** Interpretações confirmadas: próximo módulo fora da janela de 30 dias não
conta obrigatórios (sem contador); durante o módulo contam Antes + Durante, sem vínculo de conteúdo com dia específico.

Pendência registrada no roadmap (13/10/2026): o **painel inicial do Admin** ainda usa dados fictícios e não tinha etapa
de revisão; passa a fazer parte da **Etapa 11** (ver tabela em M). O aviso "Protótipo" da tela aponta para essa etapa.

### Etapa 5 · Parte 2 — Avisos (13/10/2026)

Autorizada em 13/10/2026, conforme a arquitetura aprovada.

- **Banco** — migração `20261013120000_avisos` (só aditiva: 2 tabelas novas, 1 função, gatilhos e regras de acesso):
  - `announcements`: turma (ou nula = todas as turmas), título (até 120), texto (até 1000), assinatura, link (só `https://`
    ou página do portal `/…`) com texto, importante, exibir de/até (datas de São Paulo), situação
    rascunho/publicado/arquivado, datas de publicação e arquivamento, autor. Histórico "de → para" no `change_log`.
  - `announcement_dismissals`: "Entendi" (aluno, aviso, quando).
  - `sp_today()`: hoje no fuso de São Paulo, usado na regra de leitura.
- **Regras no banco (RLS)**:
  - admin lê e escreve tudo, inclusive "todas as turmas";
  - coordenação lê e escreve só os avisos da turma que coordena, nunca "todas" e nunca move aviso para outra turma;
  - aluno lê só o publicado, da sua turma ou "para todas", e só dentro do período;
  - "Entendi" só em aviso comum que a pessoa consegue ler, e só em nome próprio;
  - aviso que já foi publicado não pode ser excluído (arquiva-se); só rascunho que nunca foi ao ar é excluído.
- **Admin → Avisos** (o protótipo virou real): lista com "como o aluno vê", filtros por situação (No ar, Programado,
  Rascunho, Encerrado, Arquivado), novo aviso (nasce rascunho), página do aviso com publicar/arquivar/restaurar,
  excluir rascunho, edição e histórico. Turma: qualquer uma ou "Todas as turmas".
- **Coordenação → Avisos** (novo, em `/coordenacao/avisos`): o mesmo, só para a(s) turma(s) que coordena.
- **Início do aluno**: avisos ativos logo abaixo da saudação, importantes primeiro (destacados, sem "Entendi"); comuns
  com "Entendi". Um aviso dispensado que vira importante volta a aparecer. Na pré-visualização do admin, os avisos
  seguem a data escolhida e não há "Entendi" (nada é gravado).
- Dados fictícios de avisos removidos (`demo/admin-content.ts`). Nenhum aviso de teste em produção.

### Marco — ETAPA 5 (INÍCIO DO ALUNO) CONCLUÍDA (13/10/2026)

Parte 2 aprovada pela Maryah em 13/10/2026; com isso a Etapa 5 está oficialmente concluída. Estado final, separando
**código publicado** de **banco de produção**:

| Parte | Código no portal de produção | Banco de produção |
|---|---|---|
| 1 · Início real | Publicado e em uso: Início sem dados fictícios, momentos da turma, janela de preparação de 30 dias, pendências, próximas atividades, "depois do módulo", "continuar", obrigatórios conforme o momento do módulo, pré-visualização do admin por data, aviso "Protótipo" só nas telas ainda fictícias | Sem migração, sem alteração |
| 2 · Avisos | Publicado e em uso: Admin → Avisos, Coordenação → Avisos, avisos no Início com "Entendi" (comuns) e importantes fixos até a data final | Migração `20261013120000_avisos` aplicada (só aditiva: `announcements`, `announcement_dismissals`, `sp_today()`, regras de acesso). Conferência antes/depois: 29 das 30 tabelas existentes idênticas; só `schema_info` mudou (versão). Tabelas novas vazias — nenhum aviso de teste em produção |

- Verificação da publicação (13/10/2026): `/api/saude` em produção informa o banco na versão `20261013120000_avisos`.
  Conferência definitiva do último envio: card do projeto `portal-aluno` na Vercel.
- Testes ao fechar (todos fora da produção): banco 159 · unitários 65 · E2E local: Início 41, Avisos 30;
  regressões fluxos 48, parte3 58, gestão 26, biblioteca 51, acompanhamento 21 · build com e sem Supabase.

**Pendências futuras já previstas (não bloqueiam):**

| Pendência | Onde entra |
|---|---|
| Atalho "Registrar caso" e casos recentes no Início | Etapa 6 (Meus casos) |
| Marcar entrega como "entregue" (hoje o portal mostra só o prazo) | Junto de casos e produção (Etapas 6–9), a decidir na proposta |
| "Para você" — recomendações a partir dos casos e dificuldades | Etapa 9 (Produção + recomendações) |
| Painel inicial do Admin com números reais | Etapa 11 (junto dos painéis) |
| Aviso por e-mail / notificações | MVP 2 |
| Vínculo de conteúdo com um dia específico do módulo | Não previsto agora (decidido em 13/10/2026: durante o módulo contam Antes + Durante) |
| Publicação do portal público, configuração real do Bunny, tema "inteligência", envio em lote de aulas gravadas | Pendências das Etapas 3–4, mantidas |
| Proteção de produção e backups | Etapa 11b, obrigatória antes do go-live |

### Etapa 6 — Meus casos (proposta de 13/10/2026; etapa APROVADA / CONCLUÍDA em 21/10/2026 — ver "Marco — ETAPA 6")

Arquitetura aprovada conceitualmente em 13/10/2026, com ajustes (registro com 4 essenciais; caso ≠ procedimento;
exclusão lógica para o aluno e definitiva só administrativa). Versão ajustada, registro rápido final e catálogo inicial
de procedimentos em [`ETAPA-6-MEUS-CASOS.md`](./ETAPA-6-MEUS-CASOS.md); rascunho do termo de uso v1.0 em
[`TERMO-DE-USO-v1-RASCUNHO.md`](./TERMO-DE-USO-v1-RASCUNHO.md) (não publicado). **Nada implementado.**

Arquitetura e catálogo aprovados em 13/10/2026 (ajuste final: clareamentos só experiência, sem etapa de
"Finalização"; endodontia, cirurgia e implantes incluídos; dente/sítio para implantes e enxertos; provisórios como
etapas; "Outro procedimento" só experiência; sinônimos só para busca).

### Etapa 6 · Parte 1 — banco, catálogo, regras e Admin → Procedimentos (19/10/2026)

- **Migração `20261019120000_casos`** (só aditiva): tipos `count_unit`, `procedure_kind`, `case_status`; catálogo
  `procedure_categories`, `procedures`, `procedure_steps` (unidade, conclui — no máximo uma por procedimento —, exige
  descrição), `procedure_topics`; casos `clinical_cases`, `performed_procedures` (etapa, procedimento, data, quantidade,
  dentes FDI, módulo automático pela data, descrição normalizada do "Outro", exclusão lógica), `case_difficulty_topics`
  (até 3), `case_access_grants` (estrutura, sem tela), `audit_log`; funções `case_readable`, `case_writable`,
  `can_register_cases`, `module_for_date`, `suggest_topics`, `log_case_view`, `purge_case`; visão
  `active_performed_procedures` (base da Produção). Foto de capa: coluna prevista, armazenamento na Parte 3.
- **Migração `20261019120100_catalogo_procedimentos`**: catálogo aprovado, sem acréscimos — 12 categorias,
  41 procedimentos, 56 etapas; sem vínculos com temas (o admin define).
- **Regras no banco**: catálogo lido por todos, alterado só pelo admin; caso e registros só do dono, em turma ativa;
  coordenação lê os não removidos da própria turma; admin lê todos; ninguém apaga diretamente; exclusão definitiva
  só por `purge_case` (admin, caso já removido, com motivo, auditada); abertura de caso por coordenação/admin auditada;
  identificação do paciente e textos recusam nome, CPF e telefone; turma encerrada somente leitura.
- **Admin → Procedimentos** (substitui a tela "em breve"): lista por categoria com as etapas, unidade, ✓ e uso;
  página do procedimento com "como aparece no registro", dados, etapas (criar, editar, desativar, apagar só sem
  registros), temas relacionados, "descrições frequentes" do "Outro procedimento" e histórico.
- Testes (fora da produção): banco 199 (40 novos) · unitários 70 · E2E local `procedimentos` 21; regressões avisos 30,
  Início 41 (verificações de data passaram a ser calculadas a partir de hoje), fluxos 48, parte3 58, gestão 26,
  biblioteca 51, acompanhamento 21 · build com Supabase.
- **Produção (19/10/2026, autorizada pela Maryah):** o projeto ficou pausado/indisponível e foi reativado por ela;
  verificação só de leitura antes (banco saudável, versão `avisos`, 32 tabelas íntegras; a única diferença desde 13/10
  era uma aluna convidada normalmente em 13/10). Aplicadas **só** `20261019120000_casos` e
  `20261019120100_catalogo_procedimentos`. Conferência depois: das 32 tabelas existentes, 30 idênticas; `schema_info`
  mudou só a versão; `change_log` só ganhou 109 inserções do catálogo (as 476 linhas antigas idênticas). Criados 9
  tabelas com RLS e 19 políticas (123 no total), 3 tipos, 15 funções e a visão `active_performed_procedures`
  (security invoker); nada acessível sem login. Catálogo: 12 categorias, 41 procedimentos, 56 etapas (29 concluem),
  assinatura idêntica à da migração. Casos, registros, auditoria e vínculos com temas vazios. Auth, Storage e portal
  normais (`/api/saude` com o banco em `20261019120100_catalogo_procedimentos`).

Parte 1 conferida pela Maryah em produção e concluída em 19/10/2026.

### Etapa 6 · Parte 2 — registro rápido e Meus casos (19/10/2026)

Sem migração (usa a estrutura da Parte 1). Nada de foto de capa, leitura pela coordenação/admin, auditoria visual ou
exclusão definitiva (Parte 3).

- **Registro rápido** (`/casos/novo`, celular primeiro): "Novo caso" ou "Caso em andamento"; essenciais paciente/código,
  data, procedimento (um toque na etapa: "Laminado cerâmico · Cimentação") e quantidade (− / +). Atalhos com as etapas
  mais usadas pelo aluno, busca por nome e sinônimos, lista completa por categoria; várias linhas na mesma consulta;
  dentes opcionais em quadrantes FDI (a quantidade acompanha os dentes marcados); módulo automático pela data,
  corrigível; "Completar depois" recolhido (título, supervisor informativo, Smile Cloud, dificuldade com temas
  sugeridos sem IA, facilidade, faria diferente). Recusa nome, CPF e telefone já no formulário (mesmas regras do banco);
  avisa quando o código já tem caso em andamento ("registrar nele?"). Botão "Salvar registro" fixo acima do menu.
- **Página do caso**: confirmação "Registrado ✓" com "Registrar outro neste caso" e conteúdos relacionados; andamento
  por tratamento (etapas somadas, ✓ da etapa que conclui, dentes ainda sem a etapa final); linha do tempo por consulta;
  editar cada registro (data, quantidade, dentes, módulo, observação/descrição), excluir e restaurar registro;
  completar/editar dados opcionais e temas (até 3); concluir/reabrir; excluir/restaurar o caso (exclusão lógica);
  turma encerrada somente leitura. Conteúdos relacionados: temas da dificuldade ∪ temas ligados aos procedimentos.
- **Meus casos**: cartões reais, filtros Todos · Em andamento · Concluídos · Excluídos, busca pelo código (ignora
  pontuação).
- **Início**: seção "Meus casos" com "Registrar caso" e os 2 casos recentes; atalho no rodapé.
- **"Minha produção"** fora do menu e indisponível com banco até a Etapa 9 (só a prévia sem banco mostra o protótipo).
- **Correção geral de formulários** (`ActionForm`): o React 19 limpava o formulário ao fim de toda ação, inclusive com
  erro, e a pessoa perdia o que digitou. Agora o formulário só volta aos valores salvos depois de sucesso.
- Testes (fora da produção): banco 199 · unitários 81 (11 novos) · E2E local `casos` 44 no formato celular
  (registro de caso novo em ~7 s e de 2 procedimentos com dentes em ~13 s com ritmo humano simulado).

**Parte 2 aprovada e concluída em 19/10/2026** (fluxo de registro de casos aprovado pela Maryah).

**Pendência antes do piloto (Etapa 12):** restringir o link do caso ao **domínio oficial do Smile Cloud** — por ora a
validação aceita qualquer `https://` (decisão de 19/10/2026, para não bloquear a Etapa 6).

### Etapa 6 · Parte 3 — foto de capa, leitura da coordenação/admin, auditoria e exclusão definitiva (19/10/2026)

Migração `20261020120000_casos_capa` (só aditiva): função `case_file_case` (caso a que um arquivo pertence, pelo
caminho), restrição na coluna `cover_path` (só aponta para a pasta do próprio caso; tabela ainda vazia em produção),
bucket **privado** `case-covers` (5 MB, só WebP) e 4 regras de acesso aos arquivos. O catálogo não muda.
**Aplicada em produção em 20/10/2026** (autorizada pela Maryah), com verificação somente leitura antes/depois:
de 46 itens comparados (41 tabelas, buckets, objetos e regras do Storage, regras do banco, contas), 43 idênticos; mudaram
só os 3 esperados — versão em `schema_info`, +1 bucket (`case-covers`, privado, 5 MB, só WebP; os 2 existentes
idênticos) e +4 regras do Storage (as 8 existentes idênticas). Catálogo 12/41/56 intacto; 0 casos e 0 arquivos (nenhum
dado de teste criado). Banco, Auth, REST, Storage e portal saudáveis.

- **Foto de capa (opcional, só o aluno dono, turma ativa)**: na página do caso, "Adicionar foto de capa". Orientação:
  foto intraoral ou do sorriso, sem o rosto inteiro; serve só para reconhecer o caso (documentação clínica no Smile
  Cloud). Salvar exige marcar "Confirmo que a foto não mostra o rosto inteiro…". Trocar apaga a anterior; "Remover
  foto" apaga os arquivos.
- **Tratamento da imagem**: o celular reduz a foto antes de enviar (até 2000 px); o servidor confere o formato
  (JPG, PNG, WebP, HEIC, AVIF; até 4 MB), corrige a orientação e **reencoda em WebP** — 1600 px + miniatura de 480 px —
  **sem nenhum metadado** (EXIF, GPS, câmera, data). O arquivo original nunca é gravado.
- **Privacidade da foto**: bucket privado; a foto só aparece por **link temporário de 10 min**, gerado no servidor
  para quem pode ler o caso (dono, coordenação da turma, admin). Endereço público não abre.
- **Coordenação → Casos da turma** (`/coordenacao/casos`): só a(s) turma(s) que coordena; alunos com nº de casos, em
  andamento, concluídos, registros e último registro → casos do aluno → caso em leitura (capa, andamento, linha do
  tempo, reflexão, temas, conteúdos relacionados com a situação do aluno em cada um). Casos excluídos pelo aluno não
  aparecem. Nenhum formulário ou botão de edição.
- **Admin → Casos** (`/admin/casos`, menu Clínica): a mesma leitura para **qualquer turma** (seletor), inclusive casos
  excluídos pelo aluno (marcados); auditoria recente da turma e auditoria de cada caso.
- **Auditoria**: cada abertura de um caso individual por coordenação/admin grava quem, quando, turma e aluno, **antes**
  de qualquer dado do caso sair do banco (sem permissão → "não encontrado" e nada é gravado). Listar não grava. Nunca
  guarda conteúdo clínico. O aluno não vê a auditoria.
- **Exclusão definitiva** (só admin, só caso já excluído pelo aluno): motivo obrigatório + digitar o código do
  paciente + confirmação. Apaga a foto (capa e miniatura) e depois caso, registros e temas; grava na auditoria quem,
  quando, motivo, aluno, turma, nº de registros e se havia foto.
- **Isolamento** (conferido no banco, no Storage e nas telas): colegas não veem casos nem fotos uns dos outros;
  coordenação só da própria turma; docente informado como supervisor — mesmo com login — não ganha acesso; nem
  coordenação nem admin conseguem alterar caso, registro ou foto do aluno (o banco recusa).
- **Conteúdos relacionados**: os da página do caso agora se limitam aos conteúdos da turma do caso (vale para o aluno e
  para a leitura da coordenação/admin).
- Testes (fora da produção): banco 204 (5 novos da capa) · unitários 85 (4 novos: imagem sem EXIF/GPS, orientação,
  tamanhos, recusa de não-foto e de arquivo grande) · E2E local `capa-staff` 70 + regressão das demais suítes.

#### O que cada perfil faz em Casos (Etapa 6 completa)

| | Aluno (dono) | Coordenação | Admin |
|---|---|---|---|
| Registrar caso/procedimento | ✓ (turma ativa) | — | — |
| Ver casos | Só os próprios (inclusive excluídos, em "Excluídos") | Só da própria turma, sem os excluídos pelo aluno | Todas as turmas, inclusive excluídos |
| Editar, concluir/reabrir | ✓ (turma ativa) | — | — |
| Excluir / restaurar (lógico) | ✓ | — | — |
| Foto de capa | Enviar, trocar, remover | Ver | Ver |
| Conteúdos relacionados | ✓ (com o próprio progresso) | ✓ (com a situação do aluno) | ✓ (com a situação do aluno) |
| Auditoria | — | (gera ao abrir um caso) | Vê por turma e por caso |
| Exclusão definitiva | — | — | Só de caso já excluído pelo aluno, com motivo e confirmação |
| Turma encerrada | Só consulta | Só leitura | Só leitura |


### Etapa 6 · ajuste final — Modo de simulação do aluno (20/10/2026)

Aprovado pela Maryah em 20/10/2026. Sem migração e sem nenhuma gravação em produção.

- **Para quê:** o Admin percorre o portal exatamente como um aluno novo de uma turma — inclusive Registrar caso,
  marcar conteúdo, checklist, "Entendi" e o aceite do termo — sem ter conta de aluno e sem gerar dado real.
- **Entrada:** Admin → "Ver portal como aluno" (`/admin/simulacao`) → escolher a turma. Começa como aluno novo
  (tela do termo).
- **Faixa** âmbar listrada fixa no topo de todas as telas: "MODO DE SIMULAÇÃO · Turma X · nada é salvo", com a hora
  de término e **"Sair da simulação"** (também no Perfil e no termo). A aba do navegador mostra "[Simulação]".
- **Duração:** até sair, no máximo 2 horas. Sair ou expirar descarta todo o rascunho.
- **Rascunho temporário:** casos, registros, progresso, checklist, "Entendi" e aceite do termo ficam num cookie
  httpOnly, comprimido e **cifrado** (AES-256-GCM, chave derivada da chave secreta do servidor), válido só para a
  conta Admin que iniciou e só para a turma escolhida. Adulterado, copiado para outra conta ou vencido → ignorado.
  Limites conservadores (5 casos, 30 registros).
- **Leitura:** dados reais da turma, recortados como a RLS faria para um aluno matriculado (módulos e eventos
  publicados, conteúdos publicados/liberados/da turma, recursos publicados e liberados, equipe visível, avisos
  publicados no período e da turma; sem observações internas). Nome e dados da conta Admin não aparecem.
- **Escrita:** toda ação de aluno passa por um único controle: aluno de verdade → banco; Admin em simulação →
  rascunho, com a conexão travada em **só leitura** (insert/update/delete/funções que gravam/Storage dão erro);
  Admin fora da simulação e coordenação → bloqueado. As regras dos casos repetem as do banco (código do paciente,
  data futura, etapa ativa, descrição do "Outro", dentes, módulo automático, temas, Smile Cloud).
- **Foto de capa na simulação:** prévia só no navegador; nunca é enviada ao servidor nem ao Storage.
- **Admin → Turma → "Pré-visualizar"** a Início numa data (Etapa 5) agora abre dentro do Modo de simulação daquela
  turma (com o termo já aceito no rascunho, porque o objetivo é ver a Início naquela data).
- **Fora da simulação**, o Admin não abre as telas do aluno (vai para o seletor; conferido em cada página, a cada
  navegação — exceção: o próprio Perfil, com nome e senha da conta Admin) e nenhuma ação de aluno grava
  progresso, checklist, "Entendi" ou casos em nome dele. A coordenação continua podendo consultar o portal do aluno,
  sem gravar ações de aluno. O aceite do termo da própria conta (no login) continua normal para todos.
- **Aluno real:** comportamento inalterado.
- **Fica para depois:** "data simulada" (ver o portal como num dia futuro) e auditoria de início/fim da simulação.
- Testes (fora da produção): unitários do rascunho, das regras de visibilidade e do lacre; E2E local
  `simulacao`: fingerprint do banco idêntico antes/depois de todos os fluxos, nenhum arquivo no Storage, paridade
  tela a tela entre aluno real e Admin simulando a mesma turma, isolamento (aluna, coordenação, outra conta Admin,
  cookie adulterado), saída e expiração descartando o rascunho, e reenvio das ações capturadas na simulação como
  Admin fora dela sem gravar nada.

### Etapa 6 · ajuste final — odontograma e arcada no Registrar caso (21/10/2026)

Aprovado pela Maryah em 21/10/2026. O odontograma é **só um seletor de posições FDI** (11–48), não prontuário:
sem faces, condições, diagnóstico, anamnese, evolução, prescrição ou exames. Documentação clínica: Smile Cloud.

- **Dois caminhos para o mesmo registro** (lembra a última escolha; na primeira vez, "Por dente"):
  - *Por dente:* marcar posições (toque, deslizar o dedo ou atalhos) → escolher a etapa (só as que identificam
    posições) → observação opcional → "+ Outra etapa nos mesmos dentes" / "+ Outros dentes".
  - *Por procedimento:* escolher a etapa → o mesmo odontograma (etapas de posições) ou Superior · Inferior · Ambas
    (etapas por arcada) → observação opcional.
- **Localização na etapa, não na unidade** (`procedure_steps.location`: dentes · arcada · nenhuma). Dente → dentes,
  arcada → arcada, caso → nenhuma (fixas). Peça → escolhida etapa a etapa no Admin → Procedimentos: laminado,
  coroa total, inlay/onlay/overlay, semidireta, prótese parcial fixa e coroa sobre implante → posições FDI; placa
  oclusal → arcada. O FDI marca a posição (inclusive de elemento protético/pôntico), nunca uma condição.
- **Arcada no registro** (`performed_procedures.arch`: superior · inferior · ambas): obrigatória nas etapas por
  arcada; quantidade automática 1 ou 2.
- **Quantidade:** com posições marcadas = número de posições (não editável); sem posições, livre como antes.
- **Recusa** posições FDI ou arcada onde a etapa não identifica isso (com mensagem; nada é descartado em silêncio).
- **Observação deste registro** (até 200 caracteres), com o aviso de que não é prontuário.
- **Página do caso:** odontograma pequeno com as posições envolvidas e ✓ onde já houve a etapa que conclui (derivado
  dos registros); tocar numa posição filtra a linha do tempo. Edição de registro com o mesmo odontograma/arcada.
- **Modo de simulação:** odontograma e arcada funcionam no rascunho, sem gravar nada.
- **Migração `20261021120000_odontograma_arcada`** (só aditiva): tipos `step_location` e `dental_arch`, coluna
  `location` (preenchida pela unidade e pela tabela acima), coluna `arch`, gatilhos de coerência novos (sem alterar
  os existentes) e `arch`/`location` no fim da visão `active_performed_procedures`. **Aplicada em produção
  em 21/10/2026**, com autorização da Maryah. Fingerprint antes/depois (52 itens): mudaram só `schema_info` (versão),
  `procedure_steps` (idêntica sem a coluna `location`; `updated_at` preservado) e `change_log` (+47 registros
  automáticos `update` só de `location`; os 587 anteriores idênticos). Catálogo 12/41/56; políticas, ACLs de tabelas e
  funções, RLS, Storage e Auth idênticos; funções novas sem `execute` para `anon`/`authenticated`. Com o banco numa
  versão anterior, o portal detecta isso e segue o comportamento antigo, sem arcada.
- **Para a Minha Produção (Etapa 9), sem duplicar dados:** experiência (todas as etapas), concluídos (etapa que
  conclui), por categoria, mês, módulo, dente (cada posição listada) e arcada (campo novo; e, para posições FDI, pela
  numeração 1x/2x = superior, 3x/4x = inferior).

### Etapa 6 · polimento de UX de Meus casos (21/10/2026)

Só interface, a partir do teste manual da Maryah no Modo de simulação. Sem migração, sem mudança de banco, catálogo,
RLS, regras clínicas ou estrutura dos registros.

- **Odontograma em quatro quadrantes** (registro e página do caso, mesmo componente `ToothQuadrants`): linha média
  entre 11 | 21 e 41 | 31 e plano oclusal; orientação clínica (direita do paciente à esquerda da tela). No celular
  cada quadrante tem 2 linhas de 4 (os 4 mais próximos da linha média junto ao plano oclusal); a partir de 640 px,
  uma linha de 8. Atalhos "Todos superiores" / "Todos inferiores" ("arcada" fica só para a localização da etapa).
- **Linguagem:** "Selecionar dentes", "X dentes selecionados", "Alterar dentes"; "posição FDI" só onde pode não
  haver dente (prótese parcial fixa, implante, coroa sobre implante, enxerto ósseo). Dentes sempre exibidos e
  gravados na ordem FDI do odontograma, independentemente da ordem dos toques.
- **Acesso rápido** (no máximo 6) depois de escolher os dentes e no "Por procedimento": recentes do próprio aluno →
  frequentes (2+ registros) → sem histórico, atalhos padrão do catálogo aprovado (laminado, resina anterior e
  posterior, faceta direta, coroa total, escaneamento, endodontia, clareamento — só os compatíveis com o caminho).
  Nada novo no banco. Na simulação, só os atalhos padrão. Busca e lista completa continuam logo abaixo.
- **Procedimento → etapa:** o procedimento aparece primeiro e as etapas abaixo (Laminado cerâmico → Preparo ·
  Provisório · Cimentação) no acesso rápido, na busca, na lista completa, na linha escolhida e na linha do tempo.
  Procedimento com uma única etapa: um toque.
- **Página do caso:** sem foto, a capa vira um selo pequeno ao lado do código do paciente (com foto, igual a antes).
  Um único CTA de novo registro: "+ Registrar procedimento" (o "Registrar outro neste caso" da confirmação abria a
  mesma tela e saiu). "Completar caso" (dados opcionais e reflexão) e "Concluir caso" (status) têm funções diferentes
  e foram mantidos.

### Etapa 6 · jornada do caso (21/10/2026)

A antiga "Linha do tempo" da página do caso (aluno e leitura da coordenação/Admin) virou a **Jornada do caso**: linha
vertical contínua com um marco por consulta. Só apresentação: nada novo no banco (consulta = registros agrupados pela
data; `caseJourney` em `lib/cases/model.ts`, componente `CaseJourney`).

- Marco = data em destaque ("09 ABR 2027") e "Consulta N" pela ordem cronológica entre todas as datas do caso (a
  numeração não muda com o filtro). Dentro: procedimento uma vez e, subordinadas, as etapas (ordem do catálogo) com
  dentes/posições discretos, quantidade só quando acrescenta algo, ✓ da etapa que conclui, módulo e observação em
  segundo plano.
- Tocar num dente do mapa filtra a jornada: só as consultas (e registros) daquele dente, ainda agrupadas, com
  "N de M consultas". Na leitura da coordenação/Admin o mapa segue sem filtro, como antes: cada abertura do caso grava
  auditoria.
- Fim da linha: só o status real — "Em andamento" ou "Caso concluído · data". Nada de próxima consulta ou previsão.
- Edição, exclusão e restauração de cada registro continuam na própria etapa ("Editar").

### Marco — ETAPA 6 (MEUS CASOS) APROVADA E CONCLUÍDA (21/10/2026)

Aprovada pela Maryah em 21/10/2026, após o teste manual final no Modo de simulação. **A experiência e as decisões
arquiteturais desta etapa estão congeladas**: mudar qualquer ponto abaixo exige nova proposta e aprovação explícita.

Escopo aprovado: criação e gestão de casos; registro rápido por dente e por procedimento; odontograma FDI; arcada;
observação por registro; procedimento → etapa; foto de capa privada; reflexão e informações complementares; conclusão e
reabertura; jornada visual por consulta/data; filtro da jornada pelo odontograma; leitura somente leitura da
coordenação/Admin; auditoria; exclusão lógica/restauração pelo aluno e exclusão definitiva administrativa; Modo de
simulação sem gravações no banco ou no Storage.

**Versão de referência (visual e funcional aprovada): commit `58ff665`** na branch `claude/upbeat-bohr-8heral`
(publicada no portal de produção em 21/10/2026). O commit-marco "ETAPA 6 APROVADA — MEUS CASOS" registra este
congelamento sem nenhuma alteração funcional (o repositório não usa tags; os marcos são commits, como o da Etapa 1).

| Parte | Código no portal de produção | Banco de produção |
|---|---|---|
| 1 · Banco, catálogo, regras, Admin → Procedimentos | Publicado e em uso | `20261019120000_casos` e `20261019120100_catalogo_procedimentos` aplicadas em 19/10/2026 (só aditivas; catálogo aprovado: 12 categorias, 41 procedimentos, 56 etapas) |
| 2 · Registro rápido e Meus casos | Publicado e em uso | Sem migração |
| 3 · Capa privada, leitura coordenação/Admin, auditoria, exclusão definitiva | Publicado e em uso | `20261020120000_casos_capa` aplicada em 20/10/2026 (só aditiva; bucket privado `case-covers`) |
| Ajustes finais · Modo de simulação | Publicado e em uso | Sem migração |
| Ajustes finais · odontograma e arcada | Publicado e em uso | `20261021120000_odontograma_arcada` aplicada em 21/10/2026 (só aditiva; `procedure_steps.location`, `performed_procedures.arch`) |
| Polimento de UX e jornada do caso | Publicado e em uso | Sem migração |

Banco de produção ao fechar: versão `20261021120000_odontograma_arcada`; catálogo 12/41/56; nenhum caso ou registro de
teste (0 registros em `performed_procedures`; conferência somente leitura em 21/10/2026).

**Decisões e limites congelados (para evitar regressões)**

1. **Não é prontuário.** Nada de faces, condições/patologias, diagnóstico, queixa, anamnese, evolução, plano clínico,
   prescrição ou exames. A documentação clínica fica no Smile Cloud (link no caso). Observação por registro: nota curta
   (200 caracteres) com aviso explícito.
2. **Caso ≠ procedimento.** O caso é do paciente (iniciais/código, nunca nome, CPF ou telefone — mesmas regras na tela e
   no banco); cada registro é uma **etapa** do catálogo. "Procedimento → etapa" é só apresentação: a estrutura
   procedimento/etapa do catálogo não muda.
3. **Localização na etapa, não na unidade:** `procedure_steps.location` (dentes · arcada · nenhuma); dente/arcada/caso
   fixas, peça escolhida etapa a etapa no Admin. Arcada em `performed_procedures.arch`. Quantidade = nº de posições
   marcadas, 1–2 pela arcada, 1 por caso. Uma só regra (`resolvePlacement`) no registro real e na simulação, espelhando
   os gatilhos do banco, que conferem de novo.
4. **FDI 11–48 só como posição.** Interface fala em "dentes"; "posição FDI" só onde pode não haver dente (PPF/pôntico,
   implante, coroa sobre implante, enxerto ósseo). Dentes sempre exibidos e gravados na ordem do odontograma.
5. **Consulta = data dos registros.** Não existe tabela de consultas; numeração pela ordem cronológica de todas as
   datas do caso (não muda com o filtro). A jornada termina só no status real; nada de "próxima consulta/etapa".
6. **Acesso rápido derivado**, sem estrutura nova: recentes → frequentes → atalhos padrão do catálogo; na simulação,
   só os padrão.
7. **Privacidade da foto:** bucket privado, link assinado de 10 min gerado no servidor, sem EXIF/GPS, sem o rosto
   inteiro; a foto é opcional e só identifica o caso na lista.
8. **Coordenação/Admin só leem.** Cada abertura de caso grava auditoria antes de qualquer dado sair do banco; por isso
   o mapa de dentes deles não filtra (cada toque seria nova auditoria). O aluno não vê a auditoria.
9. **Exclusão:** o aluno só exclui logicamente (e restaura); a definitiva é só do Admin, só de caso já excluído pelo
   aluno, com motivo, código do paciente digitado e registro na auditoria.
10. **Modo de simulação:** a conta Admin continua exclusivamente Admin; cookie cifrado (AES-256-GCM), ligado ao Admin e
    à turma, até 2 h; nada é gravado no banco ou no Storage (foto só no navegador); sem aluno fictício persistente; sem
    afrouxar RLS; comportamento do aluno real inalterado. **Toda página do aluno chama `guardStudentPage()` e toda ação
    do aluno passa por `studentGate()`** — obrigatório também em páginas/ações futuras.
11. **Degradação segura:** o código detecta a versão do banco (`odontogramReady`) e segue o comportamento anterior se a
    migração ainda não estiver aplicada.
12. **Minha Produção é a Etapa 9:** usará `active_performed_procedures` (com `arch` e `location`); nenhum painel agora.
13. **Produção:** só migrações aditivas, com autorização e conferência antes/depois; testes, seeds e E2E só no ambiente
    local/CI (regra do `AGENTS.md`).

Testes ao fechar (todos fora da produção): banco 238 · unitários 106 · E2E local: casos 45, odontograma 51,
simulação 70, capa/coordenação/Admin 70, botão registrar 9, procedimentos 21, acompanhamento 21, Início 41.

**Pendências conhecidas (não bloqueiam; não iniciar sem decisão):**

| Pendência | Onde entra |
|---|---|
| Restringir o link do caso ao domínio oficial do Smile Cloud | Antes do piloto (Etapa 12) |
| Filtro por dente na leitura da coordenação/Admin sem auditoria repetida (sugerido, não decidido) | A decidir |
| Renomear "Completar caso" (reflexão/dados) para evitar confusão com "Concluir caso" (sugerido, não decidido) | A decidir |
| Minha Produção (painel) e recomendações | Etapa 9 |
| Proteção de produção e backups | Etapa 11b, obrigatória antes do go-live |

### Etapa 7 · Minha Produção (implementada em 21/10/2026; APROVADA / CONCLUÍDA em 23/10/2026 — ver "Marco — ETAPA 7")

Plano final aprovado em 21/10/2026. **Sem migração, sem tabela/view nova, sem alteração no Supabase**: tudo é derivado
dos registros da Etapa 6 no momento da leitura (`lib/production/model.ts`, regras puras com testes; carga em
`lib/production/load.ts`, reaproveitando as cargas de casos, catálogo e cronograma). Rota `/producao` (substitui o
protótipo fictício, removido junto com `demo/production.ts`), no menu Clínica → "Minha produção".

**Definições**
- **Registro válido:** registro e caso não removidos, caso da turma atual do aluno (restaurar volta a contar; exclusão
  definitiva some). O status do caso não interfere.
- **Posições** (dados gravados no registro): cada dente; arcada (ambas = superior + inferior); unidade caso = posição
  única; sem dente/arcada informados = unidades anônimas pela quantidade (contam, fora do mapa).
- **Casos clínicos:** casos com algum registro válido no recorte (detalhe: em andamento × concluídos, status atual).
- **Consultas clínicas:** pares distintos caso + data (o conceito da jornada da Etapa 6).
- **Experiências clínicas:** chaves distintas caso + data + etapa + posição. Duplicata no mesmo dia não conta duas vezes;
  repetição real em outra data é nova experiência. Não depende de como o aluno dividiu as linhas.
- **Tratamentos concluídos:** só etapas que concluem; unidades distintas caso + procedimento + posição (no máximo 1 por
  caso e procedimento na unidade caso); data e módulo da **primeira** conclusão. Procedimento "geral" e "Outro
  procedimento" nunca concluem.
- **Procedimentos diferentes:** informação secundária (procedimentos distintos registrados).
- **Módulo efetivo:** `module_auto` → recalculado na leitura pela data e pelo cronograma atual (mesma regra de
  `module_for_date`); corrigido pelo aluno → o `module_id` gravado. Nada persistido muda.
- **Anos do curso:** 1º ano = do início da turma à véspera do mesmo dia no ano seguinte; o último termina no fim da turma
  (Turma 2027: 01/02/2027–31/01/2028, 01/02/2028–31/01/2029, 01/02/2029–31/07/2029). 29/02 → 28/02 nos anos seguintes.
- Catálogo atual (categoria, "conclui", nomes) vale para o histórico; etapas/procedimentos desativados continuam contando.

**Tela:** filtros (Todo o curso · Este ano do curso · Este módulo · Período; no endereço da página) → resumo 2×2 (Casos,
Consultas, Experiências, Tratamentos concluídos) + "procedimentos diferentes" → Minha evolução (barras por mês do
início da turma até hoje, Experiências | Tratamentos concluídos, período filtrado em destaque, "Ver em tabela") →
Onde estou construindo experiência (categoria → procedimento "N experiências · N tratamentos concluídos" → etapas, ✓
na etapa final) → Meu mapa clínico (quadrantes FDI, intensidade em 4 faixas relativas ao próprio aluno, legenda: "A
intensidade indica só a quantidade de experiências registradas naquela posição. Não representa condição do dente,
qualidade, complexidade ou diagnóstico."; toque no dente: total, casos, consultas, procedimentos e etapas; arcadas,
"sem dente informado" e "por caso" à parte, sem distribuir) → Por módulo (módulos já iniciados + "Sem módulo" se
houver) → Áreas para explorar (recolhida; curso inteiro; categorias e procedimentos ativos ainda sem registro, sem
"Outro procedimento"; biblioteca só com vínculo real procedimento → tema → conteúdo liberado para a turma, até 3).
Sem ranking, comparação, percentil, meta, alerta, IA, diagnóstico ou dado fictício.

**Estados e acesso:** sem registros → bloco único com "+ Registrar caso" (sem as demais seções); período sem registros →
aviso, evolução do curso continua; sem dente → mapa some. Só o aluno: coordenação vê aviso "Minha produção é do aluno"
(visão agregada na Etapa 10); Admin fora da simulação vai ao seletor. **Modo de simulação:** números do rascunho, com o
catálogo e o cronograma reais (só leitura), nada gravado no banco ou Storage.

Testes (fora da produção): unitários 131 (26 novos de produção) · E2E local `producao` 39 (conjunto conhecido com valores
calculados à mão: todos os indicadores, filtros, categorias, mapa, módulos, cronograma alterado, remover/restaurar,
isolamento, coordenação, estado vazio, simulação com fingerprint idêntico) + regressões da Etapa 6.

### Marco — ETAPA 7 (MINHA PRODUÇÃO) APROVADA E CONCLUÍDA (23/10/2026)

Aprovada pela Maryah em 23/10/2026, após o teste manual final no Modo de simulação. **A experiência, as regras de
contagem e as decisões arquiteturais desta etapa estão congeladas**: mudar qualquer ponto abaixo exige nova proposta e
aprovação explícita.

**Versão de referência (funcional aprovada): commit `c2ab1fa`** na branch `claude/upbeat-bohr-8heral` (publicado no
portal de produção em 21/10/2026). O commit-marco "ETAPA 7 APROVADA — MINHA PRODUÇÃO" registra este congelamento sem
nenhuma alteração funcional.

**Banco e Supabase:** a etapa **não exigiu migração nem qualquer alteração no Supabase** (schema, RLS, funções, Storage,
catálogo ou dados). Banco de produção continua na versão `20261021120000_odontograma_arcada`; produção não foi
consultada nem alterada nesta etapa.

**Escopo aprovado e congelado**
- Os quatro indicadores: **Casos clínicos**, **Consultas clínicas**, **Experiências clínicas** e **Tratamentos concluídos**;
  "procedimentos diferentes" como informação secundária.
- Minha evolução (Experiências | Tratamentos concluídos, por mês, curso inteiro, período filtrado em destaque).
- Categoria → procedimento → etapas, com os tratamentos concluídos integrados a cada procedimento (sem seção própria).
- Meu mapa clínico agregado; resumo separado por arcadas, registros sem dente informado e etapas por caso.
- Produção por módulo; Áreas para explorar; Biblioteca só com vínculos reais.
- Filtros (Todo o curso · Este ano do curso · Este módulo · Período) e estados vazios.
- Modo de simulação (números do rascunho, sem gravações); acesso exclusivo do aluno.
- Ausência de ranking, comparação, percentil, metas, alertas, IA e dados fictícios.

**Decisões e limites congelados (para evitar regressões)**
1. **Tudo derivado na leitura** dos registros da Etapa 6 (`lib/production/model.ts`, regras puras); nenhuma tabela,
   view, coluna ou gravação nova para a produção do aluno. Simulação usa as mesmas regras sobre o rascunho.
2. **Registro válido:** registro e caso não removidos, caso da turma atual do aluno; restaurar volta a contar,
   exclusão definitiva some; o status do caso não interfere.
3. **Posições** vêm do registro (dentes; arcada com ambas = superior + inferior; unidade caso = posição única; sem
   posição = unidades anônimas pela quantidade).
4. **Experiência** = chave distinta caso + data + etapa + posição (duplicata no mesmo dia conta uma vez; repetição em
   outra data é nova experiência; independe de como as linhas foram lançadas).
5. **Tratamento concluído** = só etapas que concluem; unidade distinta caso + procedimento + posição (no máximo 1 por
   caso e procedimento na unidade caso); data e módulo da primeira conclusão. "Geral" e "Outro procedimento" nunca
   concluem.
6. **Consulta** = par distinto caso + data (mesmo conceito da jornada da Etapa 6). **Caso** = caso com registro válido
   no recorte.
7. **Módulo efetivo:** automático → recalculado pela data e pelo cronograma atual; corrigido pelo aluno → o gravado.
   Nada persistido é alterado.
8. **Ano do curso:** do início da turma à véspera do mesmo dia no ano seguinte; o último termina no fim da turma.
9. **Mapa:** a intensidade representa exclusivamente a quantidade de experiências na posição FDI (legenda explícita);
   arcadas nunca são distribuídas entre dentes; nada de condição, qualidade, complexidade ou diagnóstico.
10. **Áreas para explorar:** só fatos ("ainda sem registro"), sobre o curso inteiro; nenhuma classificação de "pouca
    exposição", meta, corte ou alerta até existirem referências institucionais.
11. **Biblioteca:** só procedimento → tema → conteúdo liberado para a turma; sem vínculo, nada é mostrado.
12. **Acesso:** só o aluno (coordenação vê aviso; Admin só pelo Modo de simulação). A visão agregada da turma é da
    Etapa 10.
13. O catálogo atual (categoria, "conclui", nomes) vale para o histórico; etapas e procedimentos desativados continuam
    contando.

**Testes ao fechar (todos fora da produção):** unitários 131 (26 de produção) · E2E local `producao` 39 · regressões
casos 45, odontograma 51, simulação 70 (fingerprint do banco e Storage idêntico), capa/coordenação/Admin 70, botão
registrar 9, Início 41 · build e lint. **Teste manual da Maryah no Modo de simulação: aprovado em 23/10/2026.**

**Roadmap vigente (preservado):** 8 · Mapa de Tratamento / Planejamento do Caso · 9 · Workflows Clínicos · 10 · Painel
da Coordenação/Admin · 11 · IA do Conexo (a redesenhar) · 12 · Infraestrutura, proteção e preparação para lançamento ·
13 · Piloto real · 14 · Lançamento.

**Pendências conhecidas (não bloqueiam; não iniciar sem decisão):**

| Pendência | Onde entra |
|---|---|
| "Para você" na Início e recomendação logo após registrar (da antiga Etapa 9) | Sem etapa definida |
| Referências institucionais de exposição por procedimento (para um dia classificar "pouca exposição") | Sem etapa definida (antes MVP 2) |
| Vínculos procedimento → tema (Admin → Procedimentos) e conteúdos publicados, para a Biblioteca aparecer em Áreas para explorar | Operação do Admin (sem código) |
| Bloco "Privacidade da produção" do Perfil ainda é protótipo sem efeito (opção de "visualização da turma") | A decidir junto da Etapa 10 / ranking opcional |
| Visão agregada da produção para coordenação/Admin | Etapa 10 |
| Pendências da Etapa 6 (domínio do Smile Cloud, filtro por dente na leitura da coordenação, renomear "Completar caso") | Mantidas |

### Etapa 8 · Planejamento do Caso — Parte 1: banco e regras (23/10/2026, só local)

Plano final aprovado pela Maryah em 23/10/2026 (inclui: 20 consultas planejadas por caso × 15 itens por consulta no uso
real; simulação 10 × 10 sem aumentar o cookie). **Parte 1 implementada e testada só no ambiente local. A migração NÃO
foi aplicada em produção** — aguarda relatório e autorização explícita.

- **Migração `20261023120000_planejamento_caso`** (só aditiva): tabelas `case_plan_visits` (consulta planejada:
  caso, dono, posição, observação ≤ 200 sem identificadores pessoais, `realized_on` = consulta real vinculada) e
  `case_plan_items` (etapa do catálogo, dentes, arcada, quantidade, descrição só do "Outro procedimento", posição);
  função `case_plan_writable` (dono com turma/matrícula ativas, caso em andamento e não removido); gatilhos
  `case_plan_visits_guard` (dono do caso, nasce sem vínculo, limite 20, vínculo só com registro ativo na data,
  vinculada somente leitura exceto desfazer o vínculo, exclusão em cascata permitida) e `case_plan_items_guard`
  (copia caso/dono/procedimento, etapa desativada recusada, descrição do "Outro", limite 15, consulta vinculada
  imutável); **reutiliza `performed_procedures_location` da Etapa 6** para dentes/arcada/quantidade; índice único
  caso + data vinculada; RLS: leitura por `case_readable`, escrita por `case_plan_writable`.
- **Nada da Etapa 6/7 mudou**: fingerprint local antes/depois (551 itens): 550 idênticos, só `schema_info` mudou; 30
  objetos novos, todos do planejamento. `performed_procedures`, `active_performed_procedures` e a função reutilizada
  idênticas.
- **Regras puras** (`apps/aluno/src/lib/plans/model.ts`): comparação calculada planejado × realizado (registrado como
  planejado / em parte / não registrado / também realizado), ordem de exibição, posições que faltaram (só sob pedido)
  e pré-preenchimento do registro real (etapa desativada fica de fora; regra de localização mudada → "Revise").
- Interface, ações, simulação e leitura da coordenação/Admin: Parte 2.

### Etapa 8 · Planejamento do Caso — Parte 2: interface, fluxos e simulação (23/10/2026)

**Implementada e testada só no ambiente local. Etapa 8 NÃO concluída. A migração `20261023120000_planejamento_caso`
continua NÃO aplicada em produção.** O código pode ser publicado porque a detecção de versão mantém o Planejamento
desligado enquanto produção estiver em `20261021120000_odontograma_arcada`.

- **Detecção de versão** (`lib/plans/schema.ts`): `planReady()` lê `health().schema` e só liga com
  `>= 20261023120000`. Uso real (aluno, coordenação, Admin): sem a migração nenhuma tela consulta as tabelas novas, a
  seção não aparece, as rotas do editor dão 404 e `?plano=` no registro rápido é ignorado. **Na Simulação** o
  Planejamento funciona mesmo com o banco antigo, porque vive só no rascunho cifrado (nenhuma tabela é lida/escrita).
- **Página do caso**: "Jornada do caso" intacta; abaixo, "Planejamento do caso" com o aviso "Planejamento de estudo do
  caso. Não é prontuário nem agenda; o plano clínico oficial fica no Smile Cloud." Lista vertical, linha tracejada,
  marcadores vazados, "Planejado", procedimento → etapas, dentes discretos. Vazio: "+ Planejar consulta".
- **Rotas** `/casos/[id]/planejamento/nova` e `/casos/[id]/planejamento/[consulta]`: Por dente / Por procedimento,
  catálogo procedimento → etapa (componente `ProcedureChooser` extraído do registro rápido, sem mudar comportamento),
  odontograma/arcada quando a etapa pede, vários itens, quantidade, "Outro procedimento", "Observação do planejamento
  (opcional)" ≤ 200, excluir item, salvar, editar, excluir consulta planejada; ↑ ↓ na página do caso. Sem data,
  horário, diagnóstico ou nota por item.
- **"Registrar o que foi realizado"** abre o registro rápido real da Etapa 6 pré-preenchido (caso, hoje editável,
  itens válidos, aviso "Confira e ajuste o que realmente foi feito."). Só o registro salvo grava em
  `performed_procedures`; depois disso o vínculo é tentado; se falhar, os registros ficam e a página oferece vincular
  manualmente.
- **Consulta vinculada · DD/MM**: comparação calculada ao vivo (✓ registrado como planejado; ◐ registrado em parte;
  ○ não registrado nesta consulta; + também realizado nesta consulta), "ver na Jornada", somente leitura, única ação
  "Desfazer vínculo". Para ◐/○: "Levar para a próxima consulta planejada" ou "Planejar em nova consulta" (só o que
  faltou); nada migra sozinho. "Vincular a uma consulta já registrada" lista só datas elegíveis e livres do caso.
- **Coordenação/Admin**: mesma leitura e comparação dentro da leitura do caso, sem ações, com a auditoria existente.
- **Simulação**: fluxo completo no rascunho (`lib/plans/sim.ts`), limite 10 consultas × 10 itens por caso, mensagem de
  limite existente se o cookie encher antes; arquitetura do cookie inalterada.
- **Etapa 6 (acréscimos permitidos)**: `QuickRegister` ganhou a prop opcional `fromPlan`; a ação de registro aceita
  `planVisitId` opcional. Sem ela, comportamento idêntico (regressões verdes).
- **Ativação (23/10/2026):** migração `20261023120000_planejamento_caso` aplicada em produção com autorização
  (fingerprint 551 → 581: 0 removidos, só `schema_info` alterado, 30 objetos novos). Etapa 8 ativa, aguardando
  validação visual em uso normal — **não** marcada como aprovada/congelada.

### Marco — ETAPA 8 (PLANEJAMENTO DO CASO) APROVADA E CONCLUÍDA (12/11/2026)

Aprovada pela Maryah em 12/11/2026, após uso em produção. **A experiência, o modelo de dados e as decisões desta etapa
estão congelados**: mudar qualquer ponto exige nova proposta e aprovação explícita.

**Versões de referência (funcionais aprovadas):** Parte 1 `2688434` (banco e regras) · Parte 2 `06ee749` (interface,
fluxos e Simulação), na branch `claude/upbeat-bohr-8heral`. A integração "Consultar workflow ↗" veio depois, na Etapa 9
(`6559c53`). O commit-marco "ETAPA 8 APROVADA — PLANEJAMENTO DO CASO" registra este congelamento sem alteração funcional.

**Banco:** migração `20261023120000_planejamento_caso` aplicada em produção em 23/10/2026 com autorização (551 → 581
itens; 0 removidos; só `schema_info` alterado; 30 objetos novos). Histórico de migrações alinhado (versão corrigida com
autorização).

**Escopo aprovado e congelado**
- Planejamento do caso = o que o aluno pretende fazer neste paciente; separado da Jornada (o que aconteceu). Nunca
  prontuário, agenda ou plano clínico oficial (que fica no Smile Cloud): sem data prevista, horário, diagnóstico ou nota
  por item; "Observação do planejamento (opcional)" até 200 caracteres, sem identificadores.
- Consultas planejadas (até 20 por caso, 15 itens cada) com o mesmo catálogo procedimento → etapa e as mesmas regras de
  dentes/arcada/quantidade da Etapa 6; reordenar com ↑ ↓; caso concluído/removido ou turma encerrada = somente leitura.
- "Registrar o que foi realizado" abre o registro real pré-preenchido; só o registro grava em `performed_procedures`;
  vínculo por caso + data, tentado depois do registro; vinculada = somente leitura (só "Desfazer vínculo").
- Comparação calculada ao vivo: ✓ registrado como planejado · ◐ em parte · ○ não registrado · + também realizado; levar
  o que faltou para a próxima/nova consulta só sob pedido (nada migra sozinho).
- Coordenação/Admin: leitura dentro do caso, sem ações, com a auditoria existente. Simulação: fluxo completo no
  rascunho, limite 10 × 10, cookie inalterado.

**Testes ao fechar (todos fora da produção):** banco 280 (41 do planejamento) · unitários 155 · E2E planejamento 49,
banco antigo 11 · regressões casos 45, odontograma 51, simulação 70, produção 39, capa/coordenação/Admin 70, botão
registrar 9, Início 41 · build, lint e typecheck. **Aprovação da Maryah: 12/11/2026.**

### Etapa 9 · Workflows Clínicos — Parte 1: banco e regras (24/10/2026, só local)

Plano aprovado pela Maryah em 24/10/2026, com 3 ajustes: procedimento desativado esconde o workflow dos alunos (sem
apagar nem despublicar; reativado, volta); nenhum "Normalmente segue" — sem próximos passos cadastrados, a seção não
aparece; checklist só em `sessionStorage`, com "Desmarcar tudo", sem prazo. **Parte 1 implementada e testada só no
ambiente local. A migração NÃO foi aplicada em produção.** Telas e remoção do protótipo "Pensar": Partes 2 e 3.

Arquitetura conceitual: Workflow = como fazer · Planejamento do caso = o que pretendo fazer neste paciente · Jornada =
o que realmente fiz · Minha Produção = o que estou construindo na formação.

- **Migração `20261024120000_workflows_clinicos`** (só aditiva): tipo `workflow_item_kind` (passo, material,
  atenção) e 5 tabelas — `workflows` (um ativo por procedimento; nome e categoria vêm do catálogo; descrição curta,
  status, ordem, `published_at`, `archived_at`, `created_by`, `updated_by`), `workflow_stages` (nome, endereço
  gerado do nome, ordem, ligação opcional com a etapa do catálogo do mesmo procedimento), `workflow_stage_items`,
  `workflow_stage_next` (condição, destino no mesmo workflow e/ou orientação) e `workflow_stage_contents` (referência
  a conteúdo publicado da Biblioteca, sem cópia).
- **Quem pode**: `workflow_editor()` = admin ativo ou perfil de coordenação ativo com matrícula de coordenação ativa
  em turma ativa — escreve só nas 5 tabelas novas. `workflow_readable()` = editor, ou matrícula ativa vendo
  workflow publicado de procedimento ativo. Vínculo de conteúdo só aparece para quem pode ler o conteúdo.
- **Regras no banco**: "Outro procedimento" recusado; procedimento desativado não aceita workflow novo; nasce
  rascunho; publicado exige ≥ 1 etapa e ≥ 1 passo por etapa (gatilho adiado, conferido no fim da transação — por isso
  `workflow_add_stage` cria etapa + primeiro passo juntos); publicado não se exclui (arquiva); limites 15 etapas,
  30 itens por tipo, 6 próximos passos, 6 conteúdos; qualquer mudança atualiza `updated_at`/`updated_by`; histórico
  interno no `change_log` existente (sem tela de versões).
- **Nada existente mudou**: fingerprint local 581 → 668 itens: 0 removidos, só `schema_info` alterado, 87 objetos
  novos, todos do Workflow.
- **Regras puras** (`apps/aluno/src/lib/workflows/model.ts`): seções da etapa, próximos passos exatamente como
  cadastrados (sem inferência), validação para publicar, visibilidade do aluno (para a Simulação), busca sem acento,
  agrupamento por categoria do catálogo, link contextual do Planejamento e checklist em `sessionStorage`.

### Etapa 9 · Workflows Clínicos — Parte 2: editor Admin + Coordenação (26/10/2026)

Parte 1 aprovada (commit de referência `5e0e7da`). **A migração continua só local; produção segue em
`20261023120000_planejamento_caso`.** Experiência do aluno, menu Clínica, checklist do aluno, "Consultar workflow" no
Planejamento e remoção do protótipo "Pensar": Parte 3.

- **Rotas** (mesmos componentes nas duas áreas, `components/workflows/editor/`): `/admin/workflows` e
  `/coordenacao/workflows` — lista → `novo` → `[id]` (workflow) → `[id]/etapas/[etapa]` (conteúdo da etapa). As
  telas de protótipo do Admin (árvore de decisão com dados fictícios) foram substituídas; o protótipo do aluno fica.
- **Lista**: agrupada pelas categorias do catálogo; status, nº de etapas, última atualização e "por quem" (quando a
  pessoa pode ver o perfil), aviso de procedimento desativado, busca (nome, sinônimo, categoria), filtro por status,
  ↑ ↓ dentro da categoria.
- **Novo**: procedimento do catálogo (agrupado por categoria); "Outro", inativo e já com workflow ativo aparecem
  desabilitados com o motivo; descrição curta opcional; nasce rascunho.
- **Workflow**: cabeçalho do catálogo, status, última atualização, aviso de procedimento desativado, descrição, etapas
  com ↑ ↓, "+ Adicionar etapa" (nome, etapa equivalente do catálogo opcional — só do mesmo procedimento —, primeiro
  passo, obrigatório se publicado), publicação com pendências explicadas ("A etapa "Prova" ainda não possui nenhum
  passo."), Publicar / Despublicar / Arquivar / Restaurar / Excluir rascunho (só nunca publicado). "Ver como aluno"
  preparado e desabilitado até a Parte 3 (ativado na Parte 3).
- **Etapa**: nome + ligação com o catálogo; blocos separados — Passo a passo (01, 02…), Checklist de materiais (□ só
  visual), Pontos de atenção (opcional), Próximos passos (condição, destino no workflow e/ou orientação; nada
  inferido), Para aprofundar (conteúdos publicados que a pessoa pode ler; vínculo antigo indisponível preservado como
  "Conteúdo indisponível para alunos", sem revelar título à coordenação). Cada item: ↑ ↓, Editar ali mesmo, Excluir.
- **Permissões**: tudo pela RLS da Parte 1. Coordenação ativa usa `/coordenacao/workflows` (cartão no painel e link no
  menu); `/admin` continua só do Admin. Coordenação de turma encerrada vê "Sem acesso ao editor".
- **Banco antigo**: `workflowsReady()` (versão ≥ `20261024120000`); sem a migração as telas mostram um aviso e não
  consultam as tabelas novas, e a coordenação não vê cartão nem link.

### Etapa 9 · Workflows Clínicos — Parte 3: experiência do aluno + integrações (02/11/2026)

Parte 2 aprovada (commit de referência `3d0f850`). **A migração continua só local; produção segue em
`20261023120000_planejamento_caso`.** Etapa 9 implementada, aguardando validação e autorização da migração.

- **Menu**: Clínica → Meus casos · Minha produção · **Workflows clínicos**. A área "Pensar" e o protótipo de árvore
  de decisão (com dados fictícios) foram removidos. No celular, dentro da Clínica, uma linha discreta leva às três
  páginas (a barra inferior mostra só as áreas). Sem a migração, a entrada e essa linha não aparecem.
- **Rotas**: `/workflows` (publicados de procedimento ativo, por categoria do catálogo, busca por nome, sinônimo e
  categoria), `/workflows/[slug]` (visão geral: categoria, descrição, última atualização, aviso de referência, etapas
  numeradas) e `/workflows/[slug]/[etapa]` (passo a passo numerado, checklist de materiais, pontos de atenção, próximos
  passos só cadastrados, conteúdos da Biblioteca legíveis, ← → só pela ordem do workflow). `[slug]` = slug do
  procedimento no catálogo. Sem progresso, conclusão ou porcentagem.
- **Checklist**: `sessionStorage` da aba, com "Desmarcar tudo"; nada vai ao servidor.
- **Planejamento do caso**: nos itens com workflow publicado (procedimento ativo), "Consultar workflow ↗" — abre a etapa
  ligada à etapa do catálogo do item, senão a visão geral, com `?caso=` para "← Voltar ao caso". Só navegação. A
  leitura do caso pela coordenação/Admin não mostra o link.
- **Simulação**: mesma experiência do aluno (filtro explícito de publicado + procedimento ativo, conteúdos pela
  visibilidade da turma simulada); nada é gravado e o cookie não muda.
- **"Ver como aluno"** no editor: ativo só para workflow publicado de procedimento ativo (abre a tela definitiva;
  Admin e coordenação podem abrir as telas de workflow publicadas fora da Simulação — `guardStudentPage({ staffView })`).
  Rascunho nunca fica legível ao aluno; sem prévia administrativa de rascunho nesta etapa.

### ETAPA 9 · IMPLEMENTADA EM PRODUÇÃO (02/11/2026) — aprovada em 12/11/2026, ver "Marco — ETAPA 9"

- Supabase de produção restaurado pela Maryah (pausado por inatividade) e auditado só por leitura antes da migração:
  versão `20261023120000_planejamento_caso`, histórico alinhado, 1 migração pendente, idêntica ao commit `5e0e7da`.
- **Migração `20261024120000_workflows_clinicos` aplicada com autorização.** Fingerprint 581 → 668: 0 removidos, só
  `schema_info` alterado, 87 objetos novos (iguais aos do teste local). Casos, registros, Planejamento, catálogo,
  Biblioteca, módulos, matrículas, perfis, `auth.users` e Storage idênticos. Nenhum workflow de teste criado.
- O histórico de migrações registrou a versão `20261102142609` (hora da aplicação, como nas anteriores), não
  `20261024120000`; corrigir só com autorização.
- **Não** marcada como aprovada/congelada: aguarda a validação visual da Maryah no portal.

### Marco — ETAPA 9 (WORKFLOWS CLÍNICOS) APROVADA E CONCLUÍDA (12/11/2026)

Aprovada pela Maryah em 12/11/2026, após a validação visual em produção (workflow real criado, publicado e conferido em
"Ver como aluno"). **A experiência, o modelo de dados e as decisões desta etapa estão congelados**: mudar qualquer ponto
abaixo exige nova proposta e aprovação explícita.

**Versões de referência (funcionais aprovadas):** Parte 1 `5e0e7da` (banco e regras) · Parte 2 `3d0f850` (editor
Admin/Coordenação) · Parte 3 `6559c53` (experiência do aluno e integrações), na branch `claude/upbeat-bohr-8heral`. O
commit-marco "ETAPA 9 APROVADA — WORKFLOWS CLÍNICOS" registra este congelamento sem alteração funcional.

**Banco:** migração `20261024120000_workflows_clinicos` aplicada em produção em 02/11/2026 com autorização (581 → 668
itens; 0 removidos; só `schema_info` alterado; 87 objetos novos). Histórico de migrações alinhado ao repositório
(versão corrigida com autorização).

**Escopo aprovado e congelado**
- Conceito: Workflow = como fazer · Planejamento = o que pretendo fazer neste paciente · Jornada = o que fiz · Minha
  Produção = o que estou construindo. Referência de consulta rápida; nunca prontuário, aula, tarefa ou progresso.
- Um workflow ativo por procedimento do catálogo; nome e categoria sempre do catálogo; sem "Outro procedimento" e sem
  workflow fora do catálogo na V1. Procedimento desativado esconde o workflow do aluno sem apagar nem despublicar.
- Etapas clínicas (até 15) com passo a passo, checklist de materiais, pontos de atenção, próximos passos (só os
  cadastrados, nunca inferidos) e "Para aprofundar" (referência à Biblioteca, sem cópia; indisponível some para o aluno).
- Publicado exige ≥ 1 etapa e ≥ 1 passo por etapa; editar publicado vale na hora; publicado não se exclui (arquiva).
- Admin e coordenação ativa editam (só as tabelas de workflow); aluno só lê publicado de procedimento ativo;
  institucional (todas as turmas); `updated_by` + histórico interno no `change_log`, sem versionamento.
- Aluno: Clínica → Workflows clínicos (lista por categoria com busca, visão geral, página da etapa), checklist só em
  `sessionStorage`, ← → só pela ordem do workflow, "Consultar workflow ↗" no Planejamento (só navegação), Simulação
  igual ao aluno sem gravação, "Ver como aluno" para publicados. Protótipo "Pensar" removido.

**Testes ao fechar (todos fora da produção):** banco 325 (61 de workflows) · unitários 164 · E2E workflows aluno 58,
editor 73, banco antigo 19 · regressões planejamento 49, casos 45, odontograma 51, simulação 70, produção 39,
capa/coordenação/Admin 70, botão registrar 9, Início 41 · build, lint e typecheck. **Validação visual da Maryah em
produção: aprovada em 12/11/2026.**

### Etapa 10 · Painel da Coordenação/Admin — Parte 1: auditoria, agregação e regras (12/11/2026, só local)

Escopo consolidado aprovado pela Maryah em 12/11/2026. **Parte 1 implementada e testada só no ambiente local; a migração
NÃO foi aplicada em produção** (produção segue em `20261024120000_workflows_clinicos`). Sem telas nesta parte.

- **Migração `20261112120000_auditoria_producao`** (só aditiva): função `log_student_production_view(aluno, turma)`, no
  mesmo padrão de `log_case_view` (Etapa 6): confere a sessão, permissão de Admin ativo ou coordenação ativa da turma
  (`coordinates`) e que o consultado é aluno da turma (matrícula ativa ou inativa); grava em `audit_log` quem, qual
  aluno, turma e quando (`aluno.producao.abrir`, sem dados clínicos); recusa → `false` sem gravar. Nenhuma tabela,
  política ou permissão existente muda. Fingerprint local 668 → 669 (0 removidos, só `schema_info`, 1 função nova).
- **Caminhos de leitura** (`lib/cohort/load.ts`): `cohortPanel` devolve só agregados e a linha-resumo de cada aluno;
  `studentProduction` é a única função com a produção detalhada de um aluno e grava a auditoria antes de ler. Sem a
  migração (`auditReady`), a produção individual fica indisponível.
- **Agregação** (`lib/cohort/model.ts`): por aluno, as funções da Etapa 7 sem alteração; turma = união (cada caso tem um
  dono, então não há dupla contagem). Cobertura (matriculados = matrícula ativa ou inativa, situação atual; com/sem
  registro no período), indicadores, evolução, panorama de experiências (alunos por procedimento/etapa, ordem do
  catálogo; seção "Sem registros neste período" com os procedimentos ativos), dificuldades por tema, tabela de alunos
  (padrão alfabético, último registro do curso inteiro) e contexto do cronograma. Nada de ranking ou classificação.
- **Regras do Admin** (`lib/admin/attention.ts`, `overview.ts`): convites pendentes; preparação obrigatória em rascunho
  (pendência) e nenhuma preparação cadastrada (editorial) em módulos publicados dos próximos 30 dias; conteúdo
  publicado sem tema; módulo publicado sem professor; workflows em rascunho (editorial). Procedimento sem conteúdo não é
  pendência.
- **Privacidade** (`lib/privacy/access.ts`): permissões reais verificadas nos testes de banco, fonte do texto da Parte 3.
- **Testes:** banco 351 (26 novos) · unitários 184 (20 novos) · typecheck, lint e build. As suítes E2E locais (que viviam
  fora do repositório) se perderam na recriação do ambiente; serão refeitas dentro do repositório na Parte 2.

### Etapa 10 · Parte 2 — Visão da turma, produção individual e Produção da turma (PUBLICADA em 21/11/2026)

Autorizada pela Maryah em 19/11/2026; interface aprovada e publicação controlada autorizada em 20–21/11/2026.

**Publicação (21/11/2026):**
- Migração `20261112120000_auditoria_producao` aplicada em produção (só ela; aditiva: 1 função + versão do esquema).
  O conector gravou a versão `20261121164553`; corrigida para `20261112120000` com autorização (histórico = 17 arquivos).
- Impressão digital de produção: antes `1f438feb…` (669 itens) → depois `aca9fddc…` (670); fora os 2 itens previstos
  (função nova e `schema_info`), idêntica (`5c775383…`). Corpo da função idêntico ao arquivo aprovado.
- Commit `cba144c` na branch de deploy (avanço direto de `453ef8e`); Vercel: Production "success". `/api/saude` →
  `20261112120000_auditoria_producao`.
- Sem testes autenticados em produção (sem credenciais e sem registros fictícios): cobertos pelos E2E locais.
- Pendência separada (anterior, fora do escopo): 10 testes do `apps/publico` dependem de
  `fixtures/preview/*.csv`, que nunca foi versionado.

Rotas:
- `/coordenacao` — **Visão da turma** (substitui o marcador da Etapa 10). Turmas que a pessoa coordena (matrícula de
  coordenação ativa); seletor quando há mais de uma. `?turma=` não autorizada → 404.
- `/coordenacao/alunos/[id]?turma=` — produção individual, só leitura.
- `/admin/producao` e `/admin/producao/alunos/[id]?turma=` — **Produção da turma** do Admin: o MESMO painel e a MESMA
  página individual, com todas as turmas.

Componentes (sem duplicar regras):
- `lib/production/period.ts` (`resolvePeriod`, `periodQuery`) e `components/production/PeriodFilters.tsx`: os filtros da
  Minha Produção (curso · ano do curso · módulo · período), agora usados pelas três telas.
- `components/production/ProductionReport.tsx`: corpo da Minha Produção (indicadores, evolução, categorias, mapa, por
  módulo, áreas sem registro). A Minha Produção do aluno passou a usá-lo sem mudar a saída (suíte `producao` 9/9);
  a página individual usa o mesmo componente com texto neutro (`viewer="equipe"`).
- `components/cohort/CohortPanelPage.tsx` (painel) e `StudentTable.tsx` (tabela ordenável; no celular vira lista, com a
  ordenação num menu, sem rolagem lateral). Contas: `lib/cohort/model.ts` da Parte 1, inalteradas.
- `components/cohort/StudentProductionPage.tsx`: o único caminho de dados é `studentProduction` (auditoria
  `log_student_production_view` antes de ler). Cada abertura — inclusive trocar o filtro — grava um registro. Sem a
  função no banco: estado "Produção individual indisponível", sem dados. Casos abrem na leitura de caso existente
  (`log_case_view`). Links auditados com `prefetch={false}` (nada é aberto sem clique).

Painel: cobertura (matriculados · com/sem registro no período, ativos/inativos), indicadores da Etapa 7, contexto do
cronograma, evolução mensal, panorama (alunos por procedimento/etapa, ordem do catálogo) com "Sem registros neste
período" recolhido, dificuldades por tema e tabela de alunos (padrão A→Z, qualquer coluna, sem cores/ranking).
Aviso fixo: ausência de registro no portal não significa ausência de atividade clínica.

Testes: suíte E2E `visao-turma` (67 verificações) + `tests/period.test.ts`.

### Etapa 10 · Parte 3 — Painel do Admin, "Precisa da sua atenção" e "Quem vê o quê" (PUBLICADA em 21/11/2026)

Autorizada pela Maryah em 21/11/2026; aprovada (commit `8c2fbbc`) com dois ajustes: o item agregado de módulos sem
professor ganhou a ação explícita "Definir professores em Módulos e cronograma" (→ `/admin/modulos`) e o "Trocar foto"
do Perfil foi retirado até ter função (commit `23653d8`).

**Publicação (21/11/2026):** commit `23653d8` na branch de deploy (avanço direto de `cba144c`); Vercel Production
"success". Sem migração: produção segue em `20261112120000_auditoria_producao` (17 migrações) e a impressão digital
ficou idêntica antes e depois do deploy (`aca9fddc…`, 670 itens). Rotas do Admin, da coordenação e do aluno exigem login.
Validação final local: banco 378/0, unitários 223/223, typecheck, lint, build e E2E 335/335. Sem testes autenticados em
produção (sem credenciais e sem dados fictícios). Com os dados de 21/11, o painel real mostra 1 turma ativa, 1 aluno
ativo, 0 convites, 0 conteúdos publicados, 1 workflow publicado, 41 procedimentos e, em "Precisa da sua atenção", só o
item agregado de 20 módulos publicados sem professor definido.

- **Painel inicial do Admin** (`app/admin/page.tsx`): sai o protótipo (`demo/admin.ts` removido). Números reais de
  `lib/admin/overview.ts` (turmas ativas, alunos ativos, convites pendentes, módulos e conteúdos publicados/rascunho,
  workflows, procedimentos ativos, avisos no ar, próximo módulo publicado). Só fatos de cadastro: nenhuma métrica de
  desempenho, ranking ou leitura automática da formação clínica (isso fica em Produção da turma).
- **Precisa da sua atenção** (`lib/admin/attention.ts`, regras da Parte 1) em dois grupos: **Pendências** (convite não
  aceito; preparação obrigatória em rascunho de módulo que começa em até 30 dias; conteúdo publicado sem tema; módulo
  publicado e não terminado sem professor) e **Lembretes editoriais** (módulo próximo sem nenhuma preparação;
  workflows em rascunho). Ajuste de apresentação: vários módulos sem professor viram UM item agregado com o mais
  próximo (o cronograma inteiro publicado deixaria ~20 linhas); a regra não mudou.
- **Perfil → "Quem vê o quê"**: removidos os botões fictícios de privacidade ("Minha produção é privada" / "Quero
  participar da visualização da turma") e o "Aviso de privacidade" sem destino. A seção vem de
  `lib/privacy/access.ts` (`VISIBILITY`, `PRIVACY_NOTES`): casos, produção, progresso na biblioteca, nome/e-mail e
  itens pessoais — quem vê (você, colegas, coordenação, Admin) — mais auditoria, acesso excepcional, caso excluído e
  checklist. Cada afirmação aponta um teste existente; `tests/privacy-access.test.ts` falha se a referência sumir.
- Testes novos: banco `rls_privacidade_perfil.sql` (9: perfil, lista de materiais, matrículas); unitários
  `privacy-access.test.ts` e agregação em `admin-attention.test.ts`; E2E `painel-admin` (30).
- Fora do escopo (frente separada "Gestão Operacional e Financeira do Conexo"): estoque, financeiro, repasses,
  laboratórios e empresas parceiras.

## N. Decisões

### N.1 Tomadas (v1)
| # | Tema | Decisão |
|---|---|---|
| 1 | Fonte do cronograma | **Opção A.** Banco = fonte acadêmica (módulos, aulas, docentes, cronograma). Planilha = logística, materiais, estoque, equipamentos, cachês. |
| 2 | Portal público | **Mantido e separado**, lendo do banco as informações acadêmicas (views públicas). Sem cadastro duplicado. |
| 3 | Professor | Docente = entidade de conteúdo; usuário = permissões. Professor convidado **não vê casos** no MVP. Admin e coordenação acompanham casos e produção; outros só por autorização explícita. |
| 4 | Coordenação × paciente | Coordenação **vê o identificador** (iniciais/código) para localizar/discutir casos, dentro das regras de acesso, com auditoria. |
| 5 | Paciente | **Iniciais ou código.** Nome completo nunca é armazenado. |
| 6 | Produção | Unidade de contagem **configurável por procedimento** (dente, peça, arcada, caso/paciente). Taxonomia definida depois, com a coordenação clínica, antes da etapa de casos. |
| 7 | IA | **No MVP 1, opcional e nunca dependência.** Estruturado é o caminho principal; "Descrever o que fiz" sugere procedimento/quantidade/dentes/temas; IA sugere temas da dificuldade; aluno sempre confirma; sem IA tudo funciona; recomendação só do banco. |
| 8 | Workflow | Duas camadas: MVP 1 editor estruturado + grafo automático (edição completa sem código); MVP 2 canvas. |
| 9 | Ranking | MVP 2. |
| 10 | Primeira turma | **Fevereiro de 2027.** Arquitetura multi‑turma. |
| 11 | Administração | Coordenadora é a principal operadora inicial; painel simples para pessoa não técnica (D.1). Outros admins no futuro. |
| 12 | Stack | **Next.js + Supabase (São Paulo) + Vercel.** |
| 13 | Vídeo | **Bunny Stream**, atrás da abstração `VideoPlayer`. |
| 14 | Contas | Infraestrutura em nome da empresa/instituição, não pessoal. |
| — | Conceitos | **Topics** como taxonomia central (conteúdo, workflow, procedimento, dificuldade, recomendação, dashboard). **Caso** = paciente + plano; **procedimento realizado** = evento que alimenta a produção. |

### N.3 Decisões para a Etapa 2 (06/10/2026)
| Tema | Decisão |
|---|---|
| Contas | Supabase, Vercel e Resend em nome da instituição/Conexo, nunca em contas pessoais. |
| Domínio | A definir. Desenvolvimento e prévia usam endereços temporários (`*.vercel.app`); nada bloqueia a estrutura. |
| Login | Só e-mail + senha no MVP. Sem "Entrar com Google". Sem autocadastro: contas nascem por convite. |
| 2FA | ~~Obrigatório para admin e coordenação; opcional para aluno.~~ **Removido em 07/10/2026:** nenhum perfil usa 2FA; admin, coordenação e aluno entram só com e-mail e senha. Permissões dependem apenas do papel e da matrícula (RLS). |
| Usuários | Começamos com usuários de teste. Nenhuma credencial em código ou chat; usuários reais convidados pelo painel. |
| Turma | "Especialização Conexo \| Turma 2027", fev/2027 a jul/2029 — editável pelo admin. |
| Termo de uso | Texto provisório identificado como tal. **Versionado**: tabela `terms_versions` (versão, texto, vigente desde) e `terms_acceptances` (usuário, versão, data/hora). Nova versão vigente exige novo aceite no próximo acesso. |
| Papéis | `admin`, `coordenacao`, `aluno`. Docente é entidade acadêmica (`teachers`), sem login no MVP. |
| Segurança | Regras de acesso no banco (RLS) além da interface; nenhum segredo no GitHub; nenhuma chave sensível no navegador; imagens clínicas privadas. |

### N.2 Ainda abertas (nenhuma bloqueia a Etapa 1)
| # | Decisão | Bloqueia a partir de |
|---|---|---|
| 1 | **Quem cria as contas institucionais** (Supabase, Vercel, Bunny, Anthropic, e-mail) e em nome de qual CNPJ. Alternativa se atrasar: criar em conta pessoal e **transferir** depois (Supabase e Vercel permitem transferir projetos entre organizações). | Etapa 2 (Supabase) · 4 (Bunny) · 7 (Anthropic) |
| 2 | **Lista inicial de temas (`topics`)** — ~30–60 temas para começar (ex.: isolamento, preparo, cimentação, substrato escurecido, seleção de material, ajuste oclusal…). Sugestão: definir na mesma conversa da taxonomia de procedimentos. | Etapa 4 |
| 3 | **Taxonomia de procedimentos** (lista, categorias, unidade de cada um) com a coordenação clínica, + ~50 descrições de exemplo para avaliar a IA. | Etapas 6 e 7 |
| 4 | **Número de alunos** da primeira turma. | Ajuste de custos e do limiar do ranking (não bloqueia código) |
| 5 | **Domínio** (ex.: `portal.<dominio>.com.br`) e quem administra o DNS. | Etapa 12 (piloto) |
| 6 | **Responsável institucional por LGPD**; termo de uso, aviso de privacidade, base legal, contratos com fornecedores e transferência internacional. A IA pode ir para produção **desligada** até essa revisão. | Lançamento real |
| 7 | **Política de retenção** dos casos após o fim da turma (exportar e anonimizar/excluir depois de X meses?). | Lançamento real |
| 8 | **Guia de marca completo**, logo em **SVG** e **licença web da Gilroy** (ou aprovação de uma alternativa gratuita para números). A Etapa 1 usa substituta e é trocada sem retrabalho. | Polimento visual |
| 9 | **O que é indispensável no primeiro dia de aula** se o prazo apertar (sugestão em M: login, cronograma, biblioteca, Início e casos no dia 1; workflows e painel da coordenação nas primeiras semanas). | Planejamento a partir da Etapa 5 |
| 10 | **Nome do portal** na interface (ex.: "Conexo · Portal do Aluno"). | Polimento visual |

---

## P. Alterações v0 → v1

| Seção | Mudança |
|---|---|
| 0.1 / 0.1b | Opção A decidida. Novo desenho: **repositório com dois apps** (`apps/aluno`, `apps/publico`) e pacotes compartilhados (`ui`, `db`); portal público lê o banco por **views públicas somente leitura** + planilha para logística. |
| 0.2 | Área de edição de logística do portal público migra para o mesmo login depois (MVP 2). |
| 0.3 / F | Professor sem acesso a casos confirmado; acesso extra só por autorização explícita (`case_access_grants`, tela no MVP 2). |
| 0.6 / H / L | **IA movida para o MVP 1** como camada opcional: "Descrever o que fiz", sugestão de temas da dificuldade, validação no servidor contra o banco, disjuntor, liga/desliga por configuração e por turma, tabela `ai_suggestions`. Recomendação de conteúdo continua 100% por consulta ao banco. |
| 0.8 | Unidade de contagem confirmada; taxonomia de procedimentos adiada para reunião com a coordenação clínica (sistema nasce com cadastro vazio). |
| 0.9 | Caso × procedimento realizado confirmado. |
| D.1 | Novo: requisitos do **painel admin para pessoa não técnica**. |
| E | Novas tabelas: `procedure_topics` (procedimento ↔ tema), `ai_suggestions`, `case_access_grants`, `audit_log`. |
| G.4 | Requisito explícito: no MVP 1 o admin cria/edita/publica workflows completos sem código. |
| I | Bunny Stream decidido, com abstração `VideoPlayer`. |
| J.2 | Paciente por iniciais/código (decidido); coordenação vê identificador com auditoria (decidido — v0 recomendava não). |
| K | Custo de IA passa a valer desde o MVP 1 (continua < US$ 5/mês). |
| L | MVP 1 inclui IA opcional e acesso da coordenação a casos; MVP 2 ganha tela de autorizações e login unificado no portal público. |
| M | Plano refeito em 13 etapas (IA ganhou etapa própria, a 7); dependências por etapa; nota de prazo para fevereiro/2027; **escopo detalhado da Etapa 1** (M.1) e o que será visível ao final (M.2). |
| N | Separado em decisões tomadas (N.1) e abertas (N.2), com a etapa que cada aberta bloqueia. |
| O | Nova seção de identidade visual Conexo (preliminar, a partir das páginas enviadas). |
| E.5.1, Q, O.4 (rodada de 06/10) | Foto de capa do caso (privada, RLS do caso, URL assinada, sem EXIF); ciclo Rascunho → Pré-visualização → Publicado → Arquivado com confirmação de impacto; direção visual Dark Glass. |

---

*Arquitetura v1. Aguardando autorização explícita para iniciar a Etapa 1.*


## Autossuficiência do Admin · Bloco A — B2: quadro de pendências (EM DESENVOLVIMENTO, só local)

Autorizado pela Maryah em 21/11/2026, só no ambiente local. **Nenhuma migração, carga inicial ou publicação em produção
foi autorizada.** Objetivo: substituir as abas PENDÊNCIAS, EQUIPAMENTOS, MARKETING, FOTO E VÍDEO e EXPERIENCIA da
planilha-base e os materiais a providenciar por módulo.

- Migração `20261123120000_pendencias.sql` (só aditiva): tipos `task_category`, `task_priority`, `task_status`;
  tabela `admin_tasks`; função `admin_task_editable`; gatilhos de consistência, `updated_at` e `change_log`.
- Permissões (revisadas em 23/11/2026): Admin vê, cria e edita tudo. Coordenação ativa vê as gerais **somente para
  leitura** e vê, cria e edita as da turma que coordena; não vê as específicas de outras turmas. **Ninguém exclui** —
  nem o Admin, nem pela API (sem permissão de DELETE): encerrar = Concluída ou Cancelada, histórico preservado.
  Aluno e visitante: nenhum acesso.
- Dependências: só entre pendências da mesma turma (ou ambas gerais); mudar a turma de uma pendência da qual outra da
  turma antiga depende é recusado; "Depende de" mostra só as em aberto da mesma turma (ao criar, agrupadas por turma).
- Responsável: alguém da equipe acadêmica (`faculty`) OU da **Equipe operacional** (`ops_people`), nunca os dois.
- **Equipe operacional** (aprovada em 23/11/2026, na mesma migração local): `ops_people` (nome, função, ativo) e
  `ops_people_contacts` (só o Admin). Independente de docentes: nenhuma tela acadêmica, da Biblioteca ou do site
  público lê essas tabelas. Coordenação vê só o nome. Sem exclusão (desativar). Tela `/admin/equipe-operacional`.
- Responsável: pessoa do cadastro de equipe (`faculty`), inclusive sem login.
- Telas: `/admin/pendencias`, `/coordenacao/pendencias` (mesmo componente `components/tasks/TaskBoard.tsx`), bloco
  "Pendências do módulo" no editor do módulo, contagens e "N pendências atrasadas" no painel do Admin. Sem a migração
  no banco, as telas mostram só um aviso (`lib/tasks/schema.ts`).
- Testes: banco `rls_pendencias.sql` (34), unitários `tasks-model.test.ts` e atenção, E2E `pendencias` (42).
- Divergências planilha × portal: registro permanente em `docs/DIVERGENCIAS-PLANILHA-PORTAL.md`.


## Autossuficiência do Admin · Bloco A — B1: professores e logística (EM DESENVOLVIMENTO, só local)

Aprovado pela Maryah em 23/11/2026, só no ambiente local. Migração `20261124120000_professores_logistica.sql` (só
aditiva; **não aplicada em produção**). A programação acadêmica (módulos, dias, atividades, equipe, docentes) só é
lida, nunca alterada (verificado nos testes de banco e E2E).

- `faculty_contacts`: e-mail, telefone, cidade de origem, observações (sem cachê, que fica para a Gestão Financeira).
- `module_faculty_logistics`, um registro por professor e módulo, com situações independentes:
  participação (a convidar, convidado, confirmado, recusado, cancelado); passagem (não precisa, a providenciar,
  aguardando confirmação, comprada, cancelada) com chegada/saída, responsável, "aguardando quem" e observações;
  hospedagem (não precisa, a reservar, aguardando confirmação, reservada, cancelada) com hotel, check-in/out,
  responsável, "aguardando quem" e observações.
- **Dados restritos ao Admin (decisão de 14/12/2026):** localizador, link do comprovante da passagem, número da
  reserva e link do comprovante da hospedagem ficam numa tabela separada, `module_faculty_logistics_restricted`
  (1:1 com o registro principal), cuja RLS é só `is_admin()`. Assim não vazam por nenhum caminho indireto: leitura
  direta, relacionamento (`select=*,module_faculty_logistics_restricted(*)`, inclusive em dois níveis), histórico
  (o `change_log` dessa tabela não tem turma nem módulo → só o Admin lê) ou função do banco (as três funções novas
  são `security invoker` e recusam quem não é Admin). A migração ainda não foi aplicada em produção, então a
  separação foi feita no próprio arquivo `20261124120000` (nenhum dado existente é afetado).
- Coordenação da própria turma consulta: confirmação do professor, situações de passagem e hospedagem, chegada e
  saída, hotel, check-in/out, responsáveis, "aguardando quem", observações e a agenda do professor no módulo.
  A tela mostra "Localizadores, números de reserva e comprovantes ficam só com o Admin."
- Gravação pelo Admin: função `save_module_logistics(p_row, p_restricted)` grava as duas partes numa transação.
- Permissões: Admin vê e edita; coordenação ativa consulta (só leitura) a logística dos módulos e os contatos dos
  professores ligados à turma que coordena; aluno e visitante nada; ninguém exclui. Histórico no `change_log`
  (contatos e dados restritos: só o Admin lê).
- Telas: `/admin/professores` (quadro por módulo: próximos 4, futuros ou todos; filtros "com pendência", "aguardando
  terceiros", "resolvidas"), `/admin/professores/[id]` (agenda e contato), `/coordenacao/professores` (consulta).
  Professores do módulo = equipe + atividades + quem já tem registro de logística.
- Painel do Admin: "N professores a confirmar" e "N passagens e N hospedagens pendentes" para módulos que começam em
  até 45 dias, com quantos aguardam terceiros.
- **Edição em vários módulos (aprovada em 14/12/2026):** `/admin/professores/[id]/varios-modulos`, só Admin.
  Escolher módulos (um a um, "os da agenda", todos, nenhum) e, para participação, passagem e hospedagem, uma
  situação ou "Não alterar" (padrão). Registros existentes são **preservados** por padrão; sobrescrever exige marcar a
  opção e uma confirmação própria. Sempre há **prévia** (nada gravado) com a ação por módulo (criar, atualizar,
  preservar, sem mudança) e o total; aplicar exige confirmar a quantidade. Funções `logistics_bulk_plan` (prévia) e
  `logistics_bulk_apply` (recalcula a prévia e recusa se a quantidade mudou — operação atômica). Cada registro
  criado ou alterado vai para o histórico com o autor. Registros novos começam pendentes (a convidar / a
  providenciar / a reservar): **nada é confirmado nem dispensado automaticamente**.
- Testes: banco `rls_logistica.sql` (41) e `rls_equipe_operacional.sql` (15); unitários `logistics-model.test.ts`;
  E2E `logistica` (28), `logistica-lote` (22), `seguranca-bloco-a` (30) e `equipe-operacional` (21).


## Autossuficiência do Admin · Bloco A — B3: agenda, confirmações e indicadores (EM DESENVOLVIMENTO, só local)

Aprovado em 14/12/2026. **Sem migração nova**: só lê o que B1, B2 e a programação acadêmica já gravam.
Não é controle de estoque (a Gestão Operacional e Financeira segue no roadmap separado).

- **Agenda individual** (`/admin/professores/[id]` e consulta da coordenação): cada módulo lista as atividades do
  professor (data, período, horário, título, tipo, papel), com a marca **"a confirmar"** quando a equipe ou a
  atividade está marcada como provisória na programação (`module_staff.tentative`, `session_faculty.tentative`).
- **Confirmações pendentes** (`/admin/professores/a-confirmar`, `/coordenacao/professores/a-confirmar`): lista
  consolidada por módulo futuro de quem ainda não confirmou (a convidar / convidado) e de quem tem programação
  "a confirmar", com o motivo de cada um e as contagens.
- **Painel do Admin — "Operação dos módulos":** professores confirmados × total e aguardando; programação a confirmar;
  materiais em falta (pendências de materiais com quantidade necessária maior que a disponível) e equipamentos
  pendentes (pendências de equipamentos em aberto). Sem dado, o indicador diz **"Informação não disponível"** em vez
  de zero; quantidades não informadas são contadas à parte. Nota fixa: os números vêm das pendências cadastradas e
  ainda não foram conferidos com a planilha-base.
- Testes: unitários `operations-model.test.ts`; E2E `b3-agenda-indicadores` (23).


## Estabilidade da sessão (14/12/2026)

Investigação da falha intermitente das regressões (ver `e2e/README.md`, "Estabilidade"): a causa era o ambiente de
teste (PostgREST reconectando depois do `db reset`), mas revelou um defeito real do portal: se o banco falhasse ao
ler o perfil ou o termo, `loadAuth` tratava como "sem sessão" — a pessoa com senha correta voltava calada para
`/entrar`, e se só a leitura do termo falhasse, o termo deixava de ser exigido. Agora a falha gera
`AuthUnavailableError`: no login aparece "Sua senha foi aceita, mas o portal não conseguiu carregar seu perfil
agora…", e nas páginas uma tela "Não foi possível carregar esta página agora" com "Tentar de novo" (`app/error.tsx`).
Isso também cobre o primeiro acesso depois de o Supabase Free acordar de uma pausa.
