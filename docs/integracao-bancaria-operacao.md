# Operação e homologação da integração bancária

## Mudanças no CRM

A aba **Integração bancária** exige administrador aprovado com MFA. Na ficha, selecione as instituições, confira os dados reaproveitados do lead, crie ou confirme a pasta do cliente e faça a preparação por modalidade. O motor fornece campos, pendências, análise de LTV e resultado da prévia. O comando de enviar proposta permanece desabilitado.

Em **Funil Comercial → Operações bancárias**, cada card tem identidade própria por lead e instituição. O valor e o estado do banco vêm da carteira sincronizada. O vínculo com uma proposta existente é confirmado na ficha do lead depois de consultar a carteira. O CRM registra o operador e o motivo da desvinculação. A visão comercial continua disponível.

Em modo automático, revisões posteriores aplicam o mapa de status do Funil Comercial. O mapa inicial cobre análise, aprovação, recusa e contratação. O administrador pode editar as regras. O modo manual mantém as revisões e o status bruto no histórico e conserva a etapa. Uma prévia não move o card para uma etapa da carteira.

Os uploads mantêm a versão de origem no bucket privado. Escolha **Sincronizar** na ficha para enviar uma versão imediatamente, ou aguarde a reconciliação periódica. Cada arquivo usa uma reserva por pasta e SHA-256. Conteúdos iguais reaproveitam o mesmo documento remoto e preservam as versões no CRM. A integração transporta PDF, JPEG e PNG de até 20 MB conforme o contrato do motor. A opção de análise documental usa o pipeline local e o cache do motor.

## Instalação em etapas

1. No Ubuntu, confira a revisão instalada, os jobs já persistidos e um backup restaurável do banco. Aplique as migrações Alembic, atualize o painel antigo e reinicie os workers de propostas com a versão que bloqueia envio. O rascunho CashMe permanece no painel antigo. Mantenha o remetente de Webhooks desligado nessa etapa.
2. Configure a aplicação ASGI de serviço em loopback, com ambiente privado e o mesmo banco e diretório de estado do motor. Use um Cloudflare Tunnel dedicado com origem em loopback, política Access do tipo Service Auth e validação do JWT na origem do Tunnel. O hostname de serviço é `api-credito.ferreiracostacapital.com`. Use a política para um token exclusivo do CRM. Preserve o Swagger e a interface antiga na rede interna.
3. Aplique a migração Supabase no projeto de homologação. Configure `FCC_BANK_ENGINE_ORIGIN`, `FCC_BANK_ENGINE_KEY`, `FCC_BANK_WEBHOOK_SECRET` e `CRON_SECRET` no ambiente servidor da Vercel. Use também `FCC_BANK_CF_ACCESS_CLIENT_ID` e `FCC_BANK_CF_ACCESS_CLIENT_SECRET` com o Service Token do Access. A configuração em `vercel.json` usa uma execução diária para compatibilidade com o plano Hobby. Um timer do Ubuntu chama `/api/bank-reconciliation` a cada hora com o segredo da rota. A reconciliação solicita leitura de carteira dos três bancos pelo endpoint existente do motor. Os workers no Ubuntu processam as filas de sincronização.
4. Valide a ficha de um lead sintético em ambiente isolado. Envie ao receptor `/api/bank-webhook` um evento sintético assinado e confirme recebimento, proteção contra replay e gravação. Teste o remetente real com esse receptor antes de habilitar a entrega externa. As falhas persistidas ficam em `webhook_deliveries` e os eventos em `webhook_events`. O CRM reconsulta o histórico por vínculo durante a reconciliação.
5. Aplique as mudanças em produção depois da homologação conjunta. Publique primeiro o bloqueio no motor, depois a API de serviço e migração do CRM, e por último a interface e o receptor. Para suspender o tráfego externo, desligue o remetente e retire o proxy do serviço Capital. Mantenha o worker com bloqueio de envio.

## Evidências locais

- Auditoria somente leitura do servidor e comparação dos contratos exportáveis a partir das fábricas FastAPI. A resposta autenticada do Swagger instalado continua pendente.
- O SQL em `tests/bank-operations.sql` verifica IDs preservados, unicidade, vínculo e desvínculo auditáveis, etapas automáticas, modo manual, revisões fora de ordem, repetição e permissões. O CI executa esse teste em Supabase descartável.
- A homologação local usou Supabase descartável e trafegou por TLS para a aplicação ASGI do motor com CA temporária. O teste incluiu AAL1/AAL2, gerente e administrador, seleção e criação de pasta, preparação sem documentos, LTV, prévia processada pelo worker, transferência versionada, deduplicação por conteúdo, falha WebDAV, vínculo manual, histórico, dois cards, conflito de vínculo e indisponibilidade do motor. O Nextcloud e o navegador bancário usaram substitutos de teste. O receptor aceitou HMAC válido e rejeitou uma colisão de ID e um timestamp vencido.
- O build completo do CRM fica no CI. O build local atingiu o limite de memória do host. O motor teve build e testes frontend concluídos. Sua suíte Python usa substitutos locais para o portal ao testar prévias.

A sondagem de homologação `GET /api/bank-reconciliation?check=health` exige o mesmo Bearer de reconciliação. Ela verifica a saúde e o catálogo por TLS a partir do backend da Vercel.

## Preparação compartilhada na ficha

Antes da alteração, cada card guardava modalidade, valores editados, documentos e validação próprios. **Iniciar preparação** enfileirava a preparação documental. **Validar dados** retornava pendências e uma revisão identificada pelo motor. **Analisar LTV** registrava o enquadramento por instituição. **Executar prévia Selenium** exigia a revisão válida e enfileirava o navegador.

Na ficha, selecione os destinos compatíveis com o produto do cadastro. Complete o formulário comum. **Revisar instituições** salva uma versão dos complementos, prepara os destinos e consulta validação e enquadramento. O motor fornece a chave comum, as opções e a condição de cada campo. O operador escolhe separadamente os ajustes de LTV. A operação histórica vinculada continua disponível para consulta.

**Executar prévias** enfileira as instituições prontas. Durante a execução, **Visualizar automação ao vivo** consulta quadros do display privado pelo backend da Vercel. A sessão do administrador deve continuar em MFA e corresponder ao autor da solicitação. Os dados pessoais dos quadros não são armazenados. O acesso termina com o job ou após 30 minutos. A prévia do Galleria passa da carteira real à reprodução local porque abrir o cadastro bancário reservaria um contrato.

## Financiamento imobiliário na CashMe

Na ficha de um lead com Financiamento Imobiliário, selecione a CashMe e revise os dados. A correção e a amortização fazem parte dessa revisão. **Executar prévias** abre o simulador para conferência. **Criar rascunho na CashMe** pede autorização separada para calcular, continuar para a proposta e escolher Aquisição SFI. Ambas as execuções oferecem visualização em tempo real na ficha, restrita ao administrador que iniciou o job.

Quando a carteira indicar uma operação existente, confira a identidade do titular e use **Vincular proposta existente**. Se a CashMe já tiver criado o rascunho e o job falhar ao confirmar o produto, use o identificador mostrado para verificar o registro antes de qualquer nova tentativa. O encaminhamento à análise continua bloqueado.

### Titularidade na Aquisição SFI (CashMe)

Na ficha de Financiamento Imobiliário, informe se o cliente já possui o imóvel. A revisão bancária reaproveita essa informação e, ao selecionar CashMe, pede a confirmação da estrutura da titularidade e da documentação. Quando o imóvel pertence a terceiro, aparecem as seções **Vendedor e proprietário do imóvel — CashMe** e, caso a instituição confirme a exigência de anuência, **Dados do cônjuge do vendedor**. Os dados são persistidos nas revisões já vinculadas ao lead. A renda do vendedor e do anuente fica excluída da operação. O cônjuge do comprador conserva seus próprios campos e decisão de composição de renda.

A pasta Nextcloud vinculada é compartilhada pelos participantes. Selecione o arquivo correspondente a cada pessoa, confirme os dados documentais disponíveis e preencha as pendências. A revisão identifica os papéis, o proprietário esperado e os documentos sem destino CashMe. A matrícula ou outro documento de titularidade deve sustentar a confirmação. Copropriedade, vendedor PJ, situação civil/regime não esclarecidos ou CPF divergente exigem revisão administrativa antes da automação.

A prévia do simulador e a conferência no rascunho têm resultados próprios. A segunda só pode ser iniciada quando o motor anunciar `sfi_participant_draft_available`. A revisão do imóvel somente é confirmada depois da leitura do identificador do vendedor gravado como proprietário. A tela apresenta esse resultado e deixa o encaminhamento à análise bloqueado para aquisição com vendedor ou titularidade pendente.

As duas tentativas de autenticação real de 22/12/2026 pararam na verificação humana do CashMember, confirmada por aviso visível na segunda inspeção. A implementação permanece aguardando homologação dos campos de papel, vínculo e seleção de proprietário nesse portal. As telas e a persistência foram exercitadas com dados sintéticos, sem submissão. Consulte o mapeamento da CashMe na documentação do motor FCC para os detalhes técnicos e critérios de ativação.
