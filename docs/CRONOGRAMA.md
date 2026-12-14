# Cronograma geral — até o início da especialização (11/02/2027)

Atualizado em 14/12/2026. Faltam 8 semanas e meia. Datas em **negrito** dependem de uma decisão ou ação da Maryah;
as demais são trabalho de desenvolvimento, que não avança para produção sem autorização.

| Semana | Período | O quê | Quem | Depende de |
|---|---|---|---|---|
| 1 | 14–18/12 | **Bloco A pronto para publicar** (local): privacidade dos dados de viagem, edição em vários módulos, B3 (agenda, confirmações, indicadores), backup diário preparado, falha intermitente das regressões explicada e corrigida | Claude | — (entregue em 14/12) |
| 1 | **até 18/12** | Reativar o banco de produção; decidir sobre o plano Pro; configurar os segredos de backup do GitHub (chave age + segredos); autorizar migrações B2/B1, correção do histórico e deploy | **Maryah** | — |
| 2 | 21–23/12 | Publicação do Bloco A pelo roteiro `docs/PUBLICACAO-BLOCO-A.md` (backup validado → conferência → migrações → deploy → testes de fumaça com as contas reais); primeira execução da rotina de backup | Claude + Maryah | Autorizações acima |
| 3 | 24/12–03/01 | Recesso. Rotina de backup diária em observação (aviso de falha por e-mail/issue). Sem publicações. | — | Plano Pro (sem ele, risco de nova pausa por inatividade) |
| 4–5 | 04–15/01 | **Bloco B — planilha → portal:** repetir a comparação de `DIVERGENCIAS-PLANILHA-PORTAL.md`; decisões item a item; **carga inicial** dos dados operacionais (professores, logística, pendências) por roteiro com prévia e conferência; correções acadêmicas autorizadas | Claude + **Maryah** | Autorização da carga inicial e das alterações acadêmicas |
| 6–7 | 18–29/01 | **Operação assistida:** Admin e coordenação usam o portal em paralelo com a planilha (logística do módulo 1, confirmações, pendências, materiais). Ajustes pequenos de uso. Cadastro e convites dos alunos da turma 2027 e aceite do termo. | Maryah + equipe; Claude nos ajustes | Bloco B concluído |
| 8 | 01–05/02 | **Ensaio geral:** contas reais (aluno, coordenação, Admin) percorrem o roteiro de fumaça; restauração de backup testada no mês; planilha deixa de ser a fonte (arquivada, só leitura) | Maryah + Claude | Operação assistida sem bloqueios |
| 9 | 08–10/02 | Congelamento: só correções críticas. Backup do dia antes do início. | — | — |
| — | **11/02 (qui)** | Início da especialização | — | — |
| depois | a partir de 03/2027 | Gestão Operacional e Financeira do Conexo (estoque, financeiro, repasses) — roadmap separado, não iniciado | — | Decisão de escopo |

## Riscos para a data

1. **Pausa do plano Free:** o banco já hibernou uma vez (encontrado assim em 14/12). Com aulas, uma pausa deixa todos
   sem acesso até alguém reativar. Mitigação: plano Pro (US$ 25/mês) antes da operação assistida.
2. **Publicação de dezembro escorregar para janeiro:** comprime o Bloco B e a operação assistida para 3 semanas.
   O Bloco A não precisa de dados novos para ser publicado — publicar antes do recesso é o caminho mais seguro.
3. **Carga da planilha:** a planilha continua sendo editada; a comparação precisa ser refeita imediatamente antes da carga.
4. **Convites dos alunos:** o plano gratuito de e-mail do Supabase tem limite baixo de envios por hora; com a turma
   inteira, convites podem precisar ser escalonados ou exigir SMTP próprio (item da `CONFIGURACAO.md`).
