# Histórico de migrations do CRM Parceiros

As versões de `20260513103000` a `20260929180000` preservam as versões aplicadas no projeto de produção. Elas contêm estrutura, políticas RLS, grants, funções e configuração de catálogos necessária para inicializar um banco descartável. O vínculo de produção continua explícito na CLI.

O baseline sanitizado omite a carga de modelos e versões de contratos de `20260821123000` e o backfill de registros de documentos de `20260929180000`. A estrutura dessas funcionalidades foi preservada. Em um ambiente novo, os modelos institucionais devem ser provisionados pelo processo autorizado de configuração de contratos. O banco de produção conserva seus registros e o ledger original.

Use `supabase migration list --remote` e `supabase db push --remote --dry-run --skip-vault` para confirmar as pendências no projeto vinculado. A comparação do ledger usa os timestamps. Os testes de migrations devem usar banco descartável e fixtures sintéticas.
