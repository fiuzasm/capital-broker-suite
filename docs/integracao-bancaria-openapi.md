# Inventário OpenAPI do motor em produção

Em 16 de dezembro de 2026, a instalação Ubuntu respondeu HTTP 200 ao pedido autenticado `GET /api/v1/panel/openapi` em HTTPS na porta interna 8000. O documento coincidiu integralmente com a exportação da release `19a3f0c`. O painel publicou 95 operações HTTP e 43 tipos de webhook. A própria rota de exportação fica fora do schema.

A coluna de versão anterior indica a presença do mesmo método e caminho no contrato da versão `9672ae2`. A API dedicada do CRM tem uma lista própria de rotas permitidas.

| Operação | Finalidade descrita no contrato | Versão anterior |
| --- | --- | --- |
| `GET /api/v1/client-profile-fields` | Consultar campos do cadastro | Sim |
| `POST /api/v1/client-profile/validate` | Validar informações cadastrais | Sim |
| `GET /api/v1/clients` | Listar clientes disponíveis | Sim |
| `POST /api/v1/clients` | Cadastrar cliente manualmente | Sim |
| `POST /api/v1/clients/duplicates` | Consultar possíveis duplicidades | Sim |
| `POST /api/v1/clients/refresh` | Atualizar catálogo do Nextcloud | Sim |
| `GET /api/v1/clients/{client_id}` | Consultar cadastro de cliente | Sim |
| `GET /api/v1/clients/{client_id}/documents` | Listar documentos do cliente | Sim |
| `POST /api/v1/clients/{client_id}/documents/upload` | Enviar documento para o Nextcloud | Sim |
| `POST /api/v1/clients/{client_id}/folder` | Repetir a criação de pasta | Sim |
| `GET /api/v1/clients/{client_id}/folders` | Listar pastas do cliente | Sim |
| `GET /api/v1/clients/{client_id}/profile` | Consultar cadastro e pasta | Sim |
| `PUT /api/v1/clients/{client_id}/profile` | Atualizar cadastro manual | Sim |
| `POST /api/v1/clients/{client_id}/scan` | Iniciar inventário do cliente | Sim |
| `POST /api/v1/document-analyses` | Enfileirar análise documental | Sim |
| `GET /api/v1/document-analyses/{job_id}` | Consultar job de análise documental | Sim |
| `GET /api/v1/document-analyses/{job_id}/profile` | Consultar perfil documental | Sim |
| `GET /api/v1/document-analyses/{job_id}/stats` | Consultar uso e eficiência do cache | Sim |
| `GET /api/v1/document-analysis/settings` | Consultar recursos de análise | Sim |
| `GET /api/v1/document-renames/{rename_id}` | Consultar renomeação | Sim |
| `POST /api/v1/document-renames/{rename_id}/undo` | Desfazer renomeação | Sim |
| `GET /api/v1/document-requirements` | Consultar regras documentais | Sim |
| `GET /api/v1/document-scan-jobs/{job_id}` | Consultar job de inventário | Sim |
| `GET /api/v1/document-types` | Listar tipos documentais | Sim |
| `GET /api/v1/documents/{document_id}` | Consultar metadados de documento | Sim |
| `GET /api/v1/documents/{document_id}/analysis` | Consultar resumo de análise armazenada | Sim |
| `POST /api/v1/documents/{document_id}/analysis/corrections` | Corrigir evidência armazenada | Sim |
| `POST /api/v1/documents/{document_id}/analysis/invalidate` | Invalidar a associação da análise | Sim |
| `GET /api/v1/documents/{document_id}/analysis/{section}` | Consultar seção da análise | Sim |
| `PATCH /api/v1/documents/{document_id}/classification` | Corrigir classificação | Sim |
| `GET /api/v1/documents/{document_id}/file` | Baixar arquivo do Nextcloud | Sim |
| `POST /api/v1/documents/{document_id}/rename` | Renomear documento no Nextcloud | Sim |
| `GET /api/v1/financial-platforms` | Listar instituições | Sim |
| `POST /api/v1/financial-platforms/cashme/authentication` | Solicitar teste de autenticação CashMe | Sim |
| `GET /api/v1/financial-platforms/cashme/authentication/latest` | Consultar última autenticação CashMe | Sim |
| `GET /api/v1/financial-platforms/cashme/authentication/{job_id}` | Consultar tentativa CashMe | Sim |
| `GET /api/v1/financial-platforms/galleria/products` | Consultar catálogo Galleria | Nova |
| `GET /api/v1/financial-platforms/{platform}/products/{product}` | Consultar requisitos | Sim |
| `GET /api/v1/health` | Verificar prontidão | Sim |
| `GET /api/v1/multibank/operations` | Listar revisões internas | Sim |
| `POST /api/v1/multibank/operations` | Revisar uma proposta por instituição | Sim |
| `GET /api/v1/multibank/operations/{operation_id}` | Consultar revisão por instituição | Sim |
| `POST /api/v1/multibank/operations/{operation_id}/authorize` | Autorizar destinatários revisados | Sim |
| `POST /api/v1/multibank/operations/{operation_id}/destinations/{platform}/preview` | Preencher prévia por instituição | Sim |
| `POST /api/v1/multibank/operations/{operation_id}/destinations/{platform}/retry` | Recuperar execução por instituição | Sim |
| `GET /api/v1/multibank/operations/{operation_id}/history` | Consultar histórico da operação | Sim |
| `GET /api/v1/operations` | Listar operações atuais | Sim |
| `POST /api/v1/operations/linking` | Enfileirar revisão de vínculos | Sim |
| `GET /api/v1/operations/linking/jobs/{job_id}` | Consultar job de revisão de vínculos | Sim |
| `GET /api/v1/operations/linking/latest` | Consultar última revisão de vínculos | Sim |
| `GET /api/v1/operations/{proposal_id}` | Consultar operação e vínculo | Sim |
| `GET /api/v1/operations/{proposal_id}/client` | Consultar vínculo e candidatos | Sim |
| `PATCH /api/v1/operations/{proposal_id}/client` | Alterar vínculo do cliente | Sim |
| `POST /api/v1/operations/{proposal_id}/client/external-review` | Revisar titular por serviço externo | Sim |
| `GET /api/v1/operations/{proposal_id}/documents` | Consultar documentos associados à operação | Sim |
| `GET /api/v1/operations/{proposal_id}/timeline` | Consultar linha do tempo | Sim |
| `GET /api/v1/panel/creditas` | Consultar resumo da carteira Creditas | Sim |
| `GET /api/v1/panel/integrations` | Consultar configuração das integrações | Sim |
| `POST /api/v1/panel/login` | Abrir sessão do painel | Sim |
| `POST /api/v1/panel/logout` | Encerrar sessão no navegador | Sim |
| `GET /api/v1/panel/session` | Consultar sessão | Sim |
| `GET /api/v1/panel/summary` | Consultar indicadores do painel | Sim |
| `GET /api/v1/platforms` | Listar instituições | Sim |
| `GET /api/v1/postal-codes/{postal_code}` | Consultar endereço por CEP | Sim |
| `GET /api/v1/proposal-drafts` | Listar rascunhos internos | Sim |
| `POST /api/v1/proposal-drafts` | Criar rascunho interno | Sim |
| `GET /api/v1/proposal-drafts/{draft_id}` | Consultar rascunho | Sim |
| `PATCH /api/v1/proposal-drafts/{draft_id}` | Editar rascunho | Sim |
| `GET /api/v1/proposal-drafts/{draft_id}/documents` | Listar documentos do rascunho | Sim |
| `GET /api/v1/proposal-fields` | Consultar campos da proposta | Sim |
| `GET /api/v1/proposals` | Listar propostas observadas | Sim |
| `POST /api/v1/proposals/cashme/drafts` | Salvar rascunho CashMe | Sim |
| `GET /api/v1/proposals/cashme/drafts/{job_id}` | Acompanhar rascunho CashMe | Sim |
| `POST /api/v1/proposals/eligibility/analyze` | Calcular enquadramento e ajuste mínimo | Nova |
| `GET /api/v1/proposals/eligibility/preparations/{preparation_id}/history` | Listar histórico de enquadramento | Nova |
| `GET /api/v1/proposals/eligibility/rules` | Consultar regras de enquadramento | Nova |
| `GET /api/v1/proposals/eligibility/{analysis_id}` | Consultar análise e confirmações | Nova |
| `POST /api/v1/proposals/eligibility/{analysis_id}/{platform}/confirm` | Confirmar condições por instituição | Nova |
| `POST /api/v1/proposals/execute` | Enfileirar preenchimento de prévia | Sim |
| `GET /api/v1/proposals/jobs/{job_id}` | Consultar job de prévia | Sim |
| `POST /api/v1/proposals/jobs/{job_id}/confirm` | Consultar bloqueio de submissão | Sim |
| `GET /api/v1/proposals/jobs/{job_id}/result` | Consultar resultado da prévia | Sim |
| `POST /api/v1/proposals/prepare` | Iniciar preparação da proposta | Sim |
| `GET /api/v1/proposals/prepare/{job_id}` | Consultar job de preparação | Sim |
| `POST /api/v1/proposals/validate` | Validar valores revisados | Sim |
| `GET /api/v1/proposals/{proposal_id}` | Consultar proposta observada | Sim |
| `GET /api/v1/proposals/{proposal_id}/history` | Listar revisões da proposta | Sim |
| `POST /api/v1/sync/all` | Sincronizar todas as instituições | Sim |
| `POST /api/v1/sync/cashme` | Sincronizar CashMe | Sim |
| `GET /api/v1/sync/cashme/latest` | Consultar última sincronização CashMe | Sim |
| `POST /api/v1/sync/creditas` | Solicitar sincronização | Sim |
| `GET /api/v1/sync/creditas/latest` | Consultar última sincronização | Sim |
| `POST /api/v1/sync/galleria` | Sincronizar Galleria Bank | Nova |
| `GET /api/v1/sync/galleria/latest` | Consultar última sincronização Galleria Bank | Nova |
| `GET /api/v1/sync/{job_id}` | Consultar job de sincronização | Sim |
