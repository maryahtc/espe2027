# Proposta — Clinical Decision Workflows (workflows de decisão clínica)

**Status: PROPOSTA para aprovação da Maryah (15/12/2026). Nada implementado, nenhuma migração escrita.**
Não depende de contratação nem de produção, e não atrasa o Bloco A. O material de origem (documento derivado
autorizado com os 26 workflows preliminares) ainda **não foi recebido**: esta proposta trata só da estrutura.

Regra-mãe pedida: **nenhum workflow novo é publicado sem aprovação científica e sem autorização de uso do material.**

---

## 1. O que já existe (Etapa 9, aprovada e congelada em 12/11/2026)

| Peça existente | O que faz hoje | Serve para decisão clínica? |
|---|---|---|
| `workflows` | 1 workflow ativo **por procedimento do catálogo**; status rascunho/publicado/arquivado | Em parte: decisão clínica não é "de um procedimento" (ex.: "Dente escurecido: clarear, faceta ou coroa?") |
| `workflow_stages` | Etapas ordenadas (até 15), com endereço estável (`slug`) | **Sim**, como "nós" do fluxo |
| `workflow_stage_next` | "Próximos passos": **condição** (`label`) + **destino** em etapa do mesmo workflow e/ou orientação | **Sim**: já é uma ramificação por resposta. Falta destino em *outro* workflow |
| `workflow_stage_items` | Passo, material, ponto de atenção | Sim, para orientação dentro de um nó |
| `workflow_stage_contents` | Referência à Biblioteca (sem cópia) | Sim, "para aprofundar" |
| `workflow_editor()` / RLS | Admin e coordenação ativa editam; aluno lê só publicado | Sim, base das permissões |
| `change_log` (`log_change`) | Quem, quando, "de → para" em cada tabela | Sim, histórico de alterações |
| Editor `/admin/workflows` e `/coordenacao/workflows` | Lista por categoria, etapas, itens, próximos passos, publicar/arquivar | Sim, mesmo editor estendido |
| Leitura do aluno `/workflows/...` | Lista, visão geral, etapa | Sim, com um "player" de perguntas |
| Planejamento do caso | "Consultar workflow ↗" — só navegação, nada gravado | Ponto de entrada para registrar a versão usada |

O que **falta** para os requisitos novos: tipo de nó (pergunta × orientação × resultado), resposta "inconclusiva /
não avaliado", destino em outro workflow, referências científicas por decisão, **versões imutáveis**, revisão com
comentários, aprovação científica, autorização de uso do material, bloqueio de versões preliminares para o aluno e
registro da versão usada em cada caso.

Ponto crítico: na Etapa 9, **editar um workflow publicado vale na hora** e **não há versionamento**. Para decisão
clínica isso é incompatível com "aprovação antes de publicar". Por isso a proposta abaixo **não muda** o
comportamento dos workflows de procedimento já publicados.

## 2. Proposta: um só sistema de Workflows, com dois tipos

Nada de segundo sistema concorrente: mesma área "Workflows clínicos", mesmo editor, mesmas permissões, mesma
Biblioteca, mesmo histórico. Cada workflow ganha um **tipo**:

- **Procedimento** (o que existe hoje): continua exatamente como aprovado na Etapa 9.
- **Decisão clínica** (novo): fluxo com perguntas e ramificações, **versionado e com aprovação científica**.

### 2.1 Categorias clínicas
Reaproveitar as **categorias do catálogo** (as mesmas da lista de workflows e da Biblioteca). Workflow de decisão
tem categoria própria e, opcionalmente, procedimentos relacionados (para aparecer no Planejamento do caso). Se as 26
decisões pedirem categorias que não existem no catálogo, elas são criadas como categorias normais (com sua aprovação).

### 2.2 Nós e respostas (reaproveitando etapas e próximos passos)
Cada etapa de um workflow de decisão vira um **nó** com um tipo:

| Tipo de nó | Conteúdo | Saídas |
|---|---|---|
| **Pergunta** | enunciado, explicação opcional, imagem opcional | ≥ 2 respostas, cada uma com destino |
| **Orientação** | texto, passos, pontos de atenção, conteúdos da Biblioteca | 1 destino (ou fim) |
| **Resultado** | caminhos clínicos possíveis **com critérios** (nunca "faça X") | nenhuma, ou "continuar em outro workflow" |

Respostas = `workflow_stage_next` estendido: a condição (`label`) é a resposta; o destino pode ser **um nó do mesmo
workflow** ou **outro workflow de decisão publicado** (roteamento entre workflows). O aluno vê a trilha percorrida e
pode voltar qualquer passo (estado na URL, nada gravado — como no protótipo original da seção G).

### 2.3 "Inconclusivo" e "Não avaliado"
Toda pergunta pode ter, além das respostas clínicas, duas saídas padronizadas que o editor oferece com um clique:
- **Inconclusivo** — o exame não permite decidir;
- **Não avaliado** — a informação ainda não foi coletada.

Cada uma tem destino próprio, normalmente um nó de **orientação** ("Antes de decidir, avalie… / solicite…"). A
validação de publicação exige que, se a pergunta oferecer essas saídas, elas tenham destino (nunca beco sem saída).

### 2.4 Referências científicas por decisão
Nova lista de referências por nó e por resposta: citação (autor, ano, título, periódico), DOI/PMID ou link, nível de
evidência opcional e observação. Material da Biblioteca continua sendo só referenciado. Validação: todo nó de
**resultado** e toda **resposta que leva a uma conduta** precisa de pelo menos 1 referência para ir à revisão.

### 2.5 Versionamento (só para o tipo decisão)
- O editor trabalha sempre num **rascunho**, nunca no que o aluno vê.
- "Enviar para revisão" congela o rascunho numa **versão numerada e imutável** (`workflow_versions`: número, conteúdo
  completo em JSON, quem enviou, quando, resumo da mudança).
- O aluno lê **só a versão publicada** (cópia congelada), nunca as tabelas de edição. Assim, editar ou revisar um
  workflow não muda nada para quem está usando.
- Publicar uma versão nova não apaga as anteriores; ficam consultáveis pelos editores e revisores, com comparação
  "versão 3 → versão 4" (nós/respostas/referências adicionados, alterados, removidos).

### 2.6 Revisão científica, comentários e aprovação
- **Revisores científicos**: lista mantida pelo Admin (inicialmente Victor e Thiago). Precisam ter login no portal.
- Cada versão enviada passa pelos estados: `em revisão` → `aprovada` ou `alterações solicitadas`.
- **Comentários por nó, resposta ou referência**, com resposta em conversa e "resolvido". Comentários são internos
  (o aluno nunca vê).
- **Aprovação**: cada revisor registra "aprovo esta versão" (nome, data, versão exata). Regra sugerida: **2 aprovações
  científicas** (Victor **e** Thiago) — ou 1, se você preferir; o banco garante a regra escolhida.
- Qualquer alteração depois de aprovada gera nova versão e nova revisão (a aprovação vale para aquela versão exata).

### 2.7 Autorização de uso do material
Cada workflow de decisão registra a **origem** (ex.: "Documento derivado autorizado — 26 workflows preliminares") e a
**autorização de uso**: quem autorizou, data, escopo e anexo/observação, registrada pelo Admin. **Publicar exige
as duas coisas: aprovação científica da versão + autorização de uso registrada.** O banco recusa a publicação se
faltar qualquer uma, mesmo que alguém tente fora da tela.

### 2.8 Bloqueio do aluno
- Rascunho, versão em revisão, versão com alterações solicitadas e versão aprovada ainda não publicada: **invisíveis
  ao aluno** (regra no banco, não só na tela).
- Os 26 workflows preliminares entram como **rascunho** e não aparecem para alunos até cumprirem 2.6 e 2.7.
- Coordenação e Admin veem a prévia "como aluno" de qualquer versão, com a faixa "Versão preliminar — não publicada".

### 2.9 Preservar a versão usada nos casos clínicos
Quando o aluno abre um workflow de decisão **a partir de um caso** ("Consultar workflow ↗"), o portal registra no caso
**qual versão** foi usada (e, se ele salvar, a trilha de respostas). Ao reabrir o caso depois de uma versão nova, ele
vê a versão que usou, com o aviso "Há uma versão mais recente". Versões usadas em casos **nunca são excluídas**
(arquivar um workflow só o tira da lista).

### 2.10 Histórico de alterações
`change_log` (já existente) em todas as tabelas novas + linha do tempo por workflow: criação, envios para revisão,
comentários, aprovações, autorização de uso, publicações e arquivamento.

## 3. Banco (resumo técnico, para quando for aprovado)

Tudo **aditivo** (regra do projeto), testado só no local/CI:

- `workflows`: coluna `kind` (`procedimento` padrão, `decisao`), `category_id` opcional, `published_version_id`
  opcional. **Uma mudança não aditiva**: `procedure_id` precisa aceitar vazio para o tipo decisão (`drop not null`,
  sem perda de dados; os workflows existentes continuam com procedimento). Isso altera o modelo congelado da
  Etapa 9 e **exige sua autorização explícita**. Alternativa sem tocar na coluna: tabela própria
  `decision_workflows` — funciona, mas cria a "segunda lista" que você pediu para evitar.
- `workflow_stages`: `node_type` (padrão `etapa`, compatível com os atuais).
- `workflow_stage_next`: `target_workflow_id` opcional e `answer_kind` (`clinica`, `inconclusivo`, `nao_avaliado`).
- Novas: `workflow_references`, `workflow_versions`, `workflow_reviewers`, `workflow_review_comments`,
  `workflow_approvals`, `workflow_material_authorizations`, `case_workflow_uses`.
- RLS: aluno lê **apenas** `workflow_versions` publicadas (tipo decisão); comentários e aprovações só editores e
  revisores; casos pela regra de casos existente.

## 4. Fases (cada uma com testes e sua aprovação antes da seguinte)

1. **Banco e regras** (local): tipos, versões, revisão, aprovação, autorização, bloqueio; ~60–80 testes de banco.
2. **Editor**: tipo decisão, nós, respostas, inconclusivo/não avaliado, referências, enviar para revisão, comparação.
3. **Revisão científica**: tela de revisão para Victor e Thiago, comentários, aprovação.
4. **Aluno**: player de perguntas com trilha, resultado com critérios e referências, vínculo com o caso.
5. **Carga dos 26 preliminares** (quando o documento autorizado chegar), sempre como rascunho, no local primeiro.

Produção só depois, com migração autorizada por você.

## 5. Decisões que dependem de você

1. **Tipo dentro de `workflows`** (recomendado; exige liberar `procedure_id` vazio) **ou tabela separada**?
2. Aprovação: **2 revisores** (Victor e Thiago) ou 1 basta?
3. Victor e Thiago terão **login** no portal? (Hoje são cadastros de professor, sem acesso.) Com qual papel — um
   papel novo "revisor científico" (recomendado: vê e comenta só workflows, sem acesso a alunos e casos) ou
   coordenação?
4. Coordenação pode **editar** workflows de decisão (proposto: sim) e **publicar** (proposto: só Admin, depois das
   aprovações)?
5. Registrar a **trilha de respostas** no caso, ou só a versão usada?
6. Quando o documento autorizado chegar: ele vem com as referências de cada decisão, ou a revisão vai completá-las?
