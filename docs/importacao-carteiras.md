# Importação de operações bancárias

No Funil, abra **Operações bancárias → Importar operações bancárias** com sua conta de administrador. A central agenda a leitura de cada carteira no worker Selenium existente. O painel mostra os contadores do job, o total no catálogo acumulado e a data da última leitura completa. Os três números podem divergir quando a conta deixa de listar operações antigas ou uma leitura falha.

Selecione as propostas que serão importadas e confira o destino antes de aprovar. Um CPF ou CNPJ completo e validado permite sugerir a criação ou localizar um lead existente. Um documento compartilhado por vários leads ou um nome coincidente sem confirmação deixa a proposta em revisão. Registre a evidência antes de vincular um caso ambíguo individualmente. As operações já vinculadas podem ser reconciliadas novamente.

Cada proposta é confirmada em uma transação SQL. Se o processamento for interrompido, reabra a seleção e repita as operações pendentes. O vínculo usa instituição e identificador original. A primeira operação ocupa o vínculo ativo disponível. Se a instituição já tiver vínculo ativo, a proposta adicional fica no histórico com card próprio. O fluxo documental da ficha continua disponível para localizar, confirmar ou criar a pasta do titular.

## Status e atualização

| Status normalizado | Etapa do Kanban |
| --- | --- |
| `IN_ANALYSIS` | Defesa enviada ao banco |
| `APPROVED` | Aprovado |
| `REJECTED` | Reprovado |
| `CONTRACTED` | Contrato emitido |

Status sem equivalência aprovada aparecem em **Mapeamento pendente** para cards automáticos. Operações canceladas, concluídas ou com recurso liberado mantêm o status original. A carteira deve confirmar o pagamento antes de usar a etapa **Pago**. O modo manual mantém a coluna escolhida e continua recebendo atualizações na ficha.

A unidade `fcc-credit-integration-reconcile.timer` dispara a reconciliação a cada hora, no minuto 39. Use o timer para alterar a frequência conforme a capacidade do servidor. O agendamento diário da Vercel continua disponível. A entrega assinada processa revisões que o motor já observou e a reconciliação busca revisões pendentes. A importação inicial grava as observações no histórico, com resumo na central. Revisões posteriores de status, etapa, subetapa ou pendência geram avisos no sino para administradores ativos. O aviso abre a integração bancária da ficha.

## Ordem de implantação

1. Confirme os serviços e salve um backup consistente do banco do motor e do Supabase.
2. Aplique a revisão Alembic do motor e instale a release no Ubuntu. Depois valide a API dedicada, as três filas e as rotas de carteira, cobertura e movimentações. Preserve o diretório de estado que contém a chave de evidências.
3. Aplique a migração do CRM. Valide a instalação em uma cópia com `tests/bank-operations.sql` e `tests/bank-portfolio-import.sql`.
4. Publique a release do CRM e abra a central com um administrador autorizado. Confirme os contadores, o estado das três leituras e a classificação dos registros. Homologue escritas com dados sintéticos em um ambiente isolado.

A cobertura efetiva depende das abas e controles que o portal disponibiliza para a conta de parceiro. Os coletores registram falhas de autenticação, de carregamento, de paginação e de detalhamento. CPF mascarado, papéis ou campos ausentes ficam pendentes de revisão. O histórico distingue as observações da FCC dos eventos fornecidos pelo portal.
