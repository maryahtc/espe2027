# Estratégia custo zero (R$ 0 em assinaturas) — dez/2026 a fev/2027

**Decisão da Maryah (15/12/2026):** nenhuma nova assinatura; Supabase continua Free; projetos Zero1 não são
transferidos agora; nada de mecanismos artificiais contra pausa por inatividade ou limites; sem mudanças estruturais
desnecessárias. Nenhum serviço contratado, nenhuma infraestrutura alterada e nenhuma migração em produção sem
autorização dela.

---

## 1. Hospedagem do portal — avaliação das opções gratuitas

| Opção | Uso comercial no plano grátis | Compatibilidade com o portal (testada) | Veredito |
|---|---|---|---|
| **Vercel Hobby** (atual) | **Não.** Os termos do Hobby limitam a uso pessoal e não comercial. Um portal de curso pago é uso comercial | Total (é onde roda hoje) | Serve para **validação interna** até a decisão de lançamento; **não** recomendado para alunos reais sem plano pago |
| **Cloudflare Workers** (Free) | Sim | Build OK (2,1 MiB compactado, abaixo do limite de 3 MiB); **179 de 180** verificações E2E passaram rodando no motor do Cloudflare (workerd) | **Não recomendado agora**: (1) **upload da foto de capa falha** — a biblioteca `sharp`, que regrava a imagem no servidor por privacidade, não roda lá; (2) o `proxy` (sessão/rotas protegidas) roda em modo **experimental, sem suporte oficial**; (3) o limite de **10 ms de CPU por requisição** do plano grátis não pode ser medido localmente. Resolver (1) muda uma regra de privacidade aprovada |
| **Netlify Free** | Sim (créditos mensais com limite rígido: ao acabar, o site para até o mês seguinte — sem cobrança) | Build do Next compilou; o empacotamento do `proxy` falhou **por falta de rede no ambiente de teste** (inconclusivo, não é incompatibilidade comprovada) | **Candidata**, mas só dá para confirmar com um deploy de teste numa conta gratuita sua. Publicar consome créditos (cada deploy de produção ≈ 15 de 300 créditos/mês) |

**Recomendação.** A migração de hospedagem **não é trivial** (Cloudflare exige mudar código e uma regra de
privacidade; Netlify depende de teste numa conta sua). Até fevereiro:

1. **Continuar desenvolvendo e validando localmente** (como nas Etapas anteriores: banco local, testes completos e
   capturas de tela/roteiros enviados a você). Nada muda na infraestrutura.
2. O portal atual na Vercel **fica como está**, sem novos deploys, até você decidir.
3. Em **janeiro**, com sua autorização, um **teste na Netlify** numa conta gratuita (sem cartão): deploy de uma
   cópia, rodar a regressão contra ela e medir o consumo de créditos. Só então decidir onde publicar para alunos.
4. Se nenhuma opção gratuita servir para uso comercial, a decisão de custo volta para você antes do lançamento.

## 2. Supabase — continua Free

- Sem nenhum "ping" ou tarefa para evitar a pausa: se pausar por inatividade, você reativa pelo painel (como em
  novembro) e os dados ficam preservados.
- O **backup diário** é uma leitura legítima com finalidade própria (cópia de segurança); não foi desenhado como
  mecanismo de manter o banco acordado. Se você preferir eliminar qualquer dúvida, ele pode rodar só em dias úteis
  ou semanalmente — mas aí não atende às 30 cópias diárias pedidas.
- O plano Free **não oferece backups baixáveis nem restauração a um ponto no tempo**: o backup do repositório
  (`ops/backup/`) é a única cópia independente.

## 3. GitHub privado (grátis)

Tornar o repositório privado no plano Free é gratuito. Impactos verificados:

| Item | Impacto |
|---|---|
| GitHub Actions | Repositório privado passa a ter cota: **2.000 min/mês e 500 MB de armazenamento de artefatos**. Uso estimado: CI ≈ 4 min por push (≈ 100 pushes/mês ≈ 400 min) + backup ≈ 10 min/dia (≈ 300 min) ⇒ **≈ 700 min/mês** |
| Artefatos de backup | 30 diários + 12 mensais ≈ 42 pacotes; hoje o banco tem ~15 MB e o Storage está vazio ⇒ bem abaixo de 500 MB. Retenção mensal de 365 dias exige ajustar a retenção máxima (Settings → Actions → General) |
| Vercel (conta pessoal) | O Hobby aceita repositório privado da própria conta: o deploy continua funcionando |
| App do Claude / sessões | Continua funcionando (acesso pelo app instalado) |
| Proteção de branch / ambientes com regras | No Free, repositórios privados não têm regras de proteção nem ambientes protegidos; por isso o backup usa **segredos do repositório** |
| Dados públicos expostos até hoje | Varredura do histórico em 15/12/2026: nenhuma chave secreta, senha de banco ou chave privada encontrada. A documentação cita nomes de professores e da equipe; tornar privado evita essa exposição daqui em diante (o que já foi público pode ter sido copiado) |

## 4. Backups dentro dos limites gratuitos

Já implementado (`.github/workflows/backup.yml`, `ops/backup/`): banco + Storage, criptografados (age), teste de
restauração isolado a cada execução, validação de integridade, 30 cópias diárias + 12 mensais, aviso de falha por
issue sem dados sensíveis. **Custo zero.** Segunda cópia independente do GitHub: download mensal para o seu Google
Drive (manual, 1 arquivo criptografado).

Para a **primeira execução real** o GitHub exige que o arquivo esteja na branch padrão (hoje a de deploy). Como
qualquer mudança nela dispara deploy na Vercel, há duas formas sem deploy de código novo: (a) você roda o
`backup.sh` localmente uma vez, guiada por mim; ou (b) mudar a branch padrão para uma branch só de operações. Ambas
dependem da sua conta e serão feitas passo a passo.

## 5. Sinais de que um plano pago será necessário

| Serviço | Limite grátis (conferir na página de preços no momento da decisão) | Sinal de alerta |
|---|---|---|
| Supabase banco | 500 MB | > 350 MB (hoje ~15 MB) |
| Supabase Storage | 1 GB de arquivos | > 700 MB, ou fotos de capa crescendo rápido |
| Supabase tráfego | 5 GB/mês de saída | > 3,5 GB/mês |
| Supabase Auth | 50 mil usuários ativos/mês; e-mail embutido com poucos envios por hora (só para testes) | Convidar alunos reais exige SMTP próprio (Resend tem plano grátis com limite diário) |
| Supabase pausa | Pausa após ~1 semana sem atividade | Quando alunos dependerem do portal no dia a dia, pausa deixa de ser aceitável ⇒ Pro |
| Supabase backups | Sem backup baixável/PITR | Quando o risco de perder horas de dados de alunos não for aceitável |
| GitHub Actions | 2.000 min/mês; 500 MB de artefatos | > 1.500 min/mês ou > 400 MB; Storage com fotos > ~10 MB por pacote ⇒ outro destino para a cópia |
| Hospedagem | Vercel Hobby: não comercial · Netlify: créditos/mês · Cloudflare: 100 mil req/dia, 10 ms CPU | **Lançamento para alunos pagantes** é o gatilho principal |

## 6. O que continua avançando sem custo

- Correções e melhorias do Bloco A (local, com regressão completa).
- **Bloco B**: ferramentas locais de comparação planilha × portal, sem carga em produção e sem mudanças acadêmicas
  não autorizadas.
- **Workflows de decisão clínica**: proposta em `docs/PROPOSTA-WORKFLOWS-DE-DECISAO.md`; implementação só local,
  após sua aprovação.
