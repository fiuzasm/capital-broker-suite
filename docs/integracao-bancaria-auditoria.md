# Auditoria técnica e desenho da integração bancária

16 de dezembro de 2026. Bases auditadas: Capital Broker Suite `e0820cc`, FCC Credit Automation `65c9d77` e checkout da instalação Ubuntu `9672ae2`. A auditoria usou observações sem escrita em produção.

| Área | Resultado |
| --- | --- |
| CRM | TanStack Start, React, Vite e Nitro/Vercel. PostgreSQL e Auth no Supabase, com migrações SQL, RLS, papéis e step-up MFA. `leads.$id.tsx` é a ficha de clientes, imóveis, operação e documentos. `funnel.tsx` usa etapas comerciais e atualiza `leads.status`. Operações bancárias precisam de etapa própria. |
| Documentos do CRM | `document_versions` registra os IDs e revisões. `lead-documents` é o bucket privado. Registros históricos com caminho `leads/` usam o adaptador WebDAV já existente. |
| FCC Imob | `src/lib/credit-integration`, `/api/credit-operation` e `/integrations/fcc-imob/v1` integram indicações, compartilhamento e formalização **comercial**. O contrato continua separado dos conectores. |
| Motor | FastAPI/Pydantic, SQLAlchemy/Alembic, SQLite instalado e opção PostgreSQL no repositório. Selenium tem workers separados da API para sincronização, preparação/prévia e autenticação CashMe. Sessão do painel usa CSRF e política LAN. Chaves existentes distinguem acesso comum e pessoal. |
| OpenAPI instalado | `GET /api/v1/health` respondeu 200 na LAN. `GET /docs` e `GET /api/v1/panel/openapi` responderam 401 sem credencial. `/openapi.json` respondeu 404 no painel. O schema gerado da fábrica no checkout instalado tem 87 operações e 39 webhooks. A fábrica do workspace gera 95 operações e 43 webhooks. As duas gerações usaram SQLite em memória. O exportador autenticado do processo em execução ainda requer validação. |
| Segurança | O motor possui autorização multibancos e retentativa com caminho de execução legado, embora os adaptadores atuais declarem submissão indisponível. A rota de rascunho CashMe cria registro persistente no portal ao clicar em “Continuar para proposta”. O responsável autorizou a criação do rascunho CashMe com a condição de que a proposta nunca seja enviada. Preservar a criação do rascunho e bloquear os caminhos de autorização e retentativa de submissão. Prévia Creditas e CashMe depende da contenção de rede após abrir o formulário, e Galleria usa fixture local. Preservar a leitura bancária. |
| Nextcloud e IA | O motor já tem perfil manual, inventário, criação de pasta e upload com chave idempotente, SHA-256, identidade WebDAV e confirmação de ETag. A análise reutiliza seu cache. Preservar e reaproveitar essas funções. |
| Outbox | Eventos de carteira são persistidos na transação do motor. Cada tentativa tem identificador, HMAC e timestamp. O remetente valida HTTPS, host e endereços públicos e aplica backoff. A configuração local instalada informa entrega desligada, sem destino ou host autorizado. Faltam retenção de falhas permanentes e receptor CRM. |
| Rede | A porta interna 8000 escuta na interface LAN com certificado autoassinado. A consulta de saída confirmou um IPv4 público. Os endereços da instalação foram omitidos da documentação pública. O equipamento tem Apache instalado, sem escuta local em 443 na inspeção. O IP observado é de saída. A interface WAN do roteador, encaminhamento, CGNAT, firewall efetivo e DNS público do novo serviço não foram confirmados. A leitura de UFW requer privilégio indisponível nesta sessão. |

## Fluxos

```mermaid
flowchart LR
  A["Admin · Supabase Auth / AAL2"] --> B["Capital Broker Suite · Vercel"]
  B --> D["Supabase · leads, vínculos, Kanban, auditoria"]
  B --> S["Supabase Storage · versões originais"]
  B -->|HTTPS · credencial de serviço| P["Proxy HTTPS · entrada dedicada"]
  P -->|loopback · API permitida| E["FCC Credit Automation · Ubuntu"]
  E --> N["Nextcloud · inventário e arquivos"]
  E --> W["Workers · carteira, prévia e IA"]
  E --> Q["Outbox persistente"]
  Q -->|HTTPS · HMAC| B
```

- O CRM é dono do lead, do vínculo manual e da etapa comercial. Uma restrição por lead e banco identifica o card. Outra restrição por banco e ID original protege a carteira de vínculos concorrentes. A apresentação compartilha a identidade e os documentos do lead. A desvinculação registra ator e motivo.
- A preparação e a prévia usam operações e jobs internos. As telas do CRM obtêm o mapa de campos e a análise do motor. Os eventos de execução só registram o progresso técnico. Eventos de carteira atualizam o card pelo ID bancário e pela revisão monotônica, preservando status bruto, data de movimentação e data de detecção.
- O receptor grava eventos por ID antes de responder. O CRM confirma a carteira pelo histórico do motor. Uma rotina autenticada reconcilia vínculos e recupera falhas. O modo manual mantém as observações bancárias e conserva a etapa escolhida.
- O proxy publica somente a API permitida a uma credencial exclusiva do CRM, com TLS público válido. O painel, Swagger, Nextcloud e navegadores permanecem no perímetro privado. Para lista de origens no firewall, confirmar os endereços de saída atribuídos ao projeto. [Apache reverse proxy](https://httpd.apache.org/docs/current/howto/reverse_proxy.html), [Vercel Static IPs](https://vercel.com/changelog/static-ips-are-now-available-for-more-secure-connectivity).
- Homologação usa bancos de dados, documentos, Nextcloud e eventos sintéticos, com prévias contidas. A entrega externa permanece desativada até receber um evento assinado no receptor homologado. O merge e o deploy dependem da homologação conjunta.
