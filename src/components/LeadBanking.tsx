import { SharedBankReview } from "./SharedBankReview";
import { destination } from "@/lib/bank-integration/shared-form";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { AdminStepUp } from "@/components/AdminStepUp";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { bankCall } from "@/lib/bank-integration/browser";
import {
  banks,
  form,
  history,
  job,
  proposal,
  type Bank,
  type BankOperation,
} from "@/lib/bank-integration/contract";
import { fmtBRL, STATUS_LABELS } from "@/lib/format";

type LeadState = {
  draft: { edits: Record<string, string>; documents: string[]; revision: number } | null;
  product: string | null;
  client: string | null;
  requiresCpf: boolean;
  operations: BankOperation[];
  transfers: { document_version_id: string; status: string }[];
  audit: { id: number; institution?: Bank; action: string; source: string; created_at: string }[];
};
type Catalog = { id: Bank; name: string; products: string[] };
type DocumentVersion = { id: string; name: string };
export type BankForm = z.infer<typeof form> & {
  defaults: Record<string, string>;
  documents: { id: string; available: boolean; metadata?: { name?: string }; path: string[] }[];
  checklist: {
    status: string;
    items: { id: string; state: string; rule: { document_type: string } }[];
  };
};
export type Progress = {
  prepared: z.infer<typeof job> | null;
  draft?: z.infer<typeof job> | null;
  preview: z.infer<typeof job> | null;
};
const products: Record<string, string> = {
  HOME_EQUITY: "Home Equity",
  AUTO_EQUITY: "Auto Equity",
  REAL_ESTATE_FINANCING: "Financiamento imobiliário",
  GALLERIA_FINANCING_50_LTV: "Financiamento imobiliário até 50% de LTV",
  GALLERIA_CREDIT_LIMIT: "Limite de crédito",
};
const auditLabels: Record<string, string> = {
  link: "Vínculo confirmado",
  unlink: "Vínculo removido",
  folder: "Pasta Nextcloud selecionada",
  stage: "Etapa comercial atualizada",
  mode: "Modo do card atualizado",
  preview: "Prévia solicitada",
  cashme_draft: "Rascunho CashMe solicitado",
  cashme_draft_authorized: "Gravação de rascunho CashMe autorizada",
  prepare: "Preparação iniciada",
};
const entryClass = "rounded-md border bg-background px-2 py-1.5 text-sm";

export function LeadBanking({ lead, documents }: { lead: string; documents: DocumentVersion[] }) {
  const qc = useQueryClient();
  const assurance = useQuery({
    queryKey: ["bank-assurance"],
    queryFn: async () =>
      (await supabase.auth.mfa.getAuthenticatorAssuranceLevel()).data?.currentLevel,
  });
  const enabled = assurance.data === "aal2";
  const state = useQuery({
    queryKey: ["bank-lead", lead],
    enabled,
    queryFn: ({ signal }) => bankCall<LeadState>({ action: "load", lead }, signal),
  });
  const catalog = useQuery({
    queryKey: ["bank-catalog"],
    enabled,
    retry: false,
    queryFn: ({ signal }) => bankCall<Catalog[]>({ action: "catalog" }, signal),
  });
  const [selected, select] = useState<Bank[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [folders, setFolders] = useState<{ id: string; name: string; path: string }[]>([]);
  const [folderQuery, setFolderQuery] = useState("");
  const [cpf, setCpf] = useState("");
  const [folder, setFolder] = useState("");
  async function run(action: object, success: string) {
    setPending(true);
    setError("");
    setMessage("");
    try {
      await bankCall({ ...action, lead });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["bank-lead", lead] }),
        qc.invalidateQueries({ queryKey: ["bank-form", lead] }),
      ]);
      setMessage(success);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Integração indisponível.");
    } finally {
      setPending(false);
    }
  }
  async function searchFolders() {
    setPending(true);
    setError("");
    try {
      const matches = await bankCall<typeof folders>({
        action: "folderSearch",
        lead,
        query: folderQuery,
      });
      setFolders(matches);
      setFolder("");
      setMessage(matches.length ? "" : "Nenhuma pasta encontrada.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Nextcloud indisponível.");
    } finally {
      setPending(false);
    }
  }
  if (assurance.isPending || (enabled && state.isPending))
    return <p>Carregando integração bancária…</p>;
  if (!enabled) return <AdminStepUp onVerified={() => void assurance.refetch()} />;
  if (!state.data) return <p role="alert">{state.error?.message}</p>;
  const data = state.data;
  return (
    <section className="space-y-5">
      <h2 className="text-lg font-semibold">Integração bancária</h2>
      <p>
        {data.product
          ? products[data.product]
          : "Confirme o produto no cadastro do lead antes de preparar."}
      </p>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <fieldset className="space-y-3 rounded-lg border p-4">
        <legend className="px-1 font-medium">Pasta e documentos</legend>
        {data.client ? (
          <p>Pasta vinculada no Nextcloud</p>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-2">
              {data.requiresCpf && (
                <label>
                  CPF do titular ou responsável
                  <input
                    className={entryClass + " block"}
                    inputMode="numeric"
                    value={cpf}
                    onChange={(event) => setCpf(event.target.value)}
                  />
                </label>
              )}
              <Button
                type="button"
                disabled={pending}
                onClick={() =>
                  void run({ action: "folderCreate", ...(cpf ? { cpf } : {}) }, "Pasta vinculada.")
                }
              >
                Criar pasta
              </Button>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <label>
                Nome da pasta
                <input
                  className={entryClass + " block"}
                  value={folderQuery}
                  onChange={(event) => setFolderQuery(event.target.value)}
                />
              </label>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => void searchFolders()}
              >
                Pesquisar pastas existentes
              </Button>
            </div>
            {folders.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <select
                  className={entryClass}
                  aria-label="Pasta encontrada"
                  value={folder}
                  onChange={(event) => setFolder(event.target.value)}
                >
                  <option value="">Selecione uma pasta</option>
                  {folders.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} · {item.path}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  disabled={!folder || pending}
                  onClick={() =>
                    void run(
                      { action: "folderSelect", client: folder, confirmed: true },
                      "Pasta vinculada.",
                    )
                  }
                >
                  Confirmar pasta selecionada
                </Button>
              </div>
            )}
          </>
        )}
        <p className="text-sm">Envie novos arquivos pela aba Checklist &amp; Documentos.</p>
        {documents.length ? (
          <ul className="space-y-2">
            {documents.map((doc) => {
              const status = data.transfers.find(
                (entry) => entry.document_version_id === doc.id,
              )?.status;
              return (
                <li className="flex flex-wrap items-center gap-2" key={doc.id}>
                  <span>
                    {doc.name} ·{" "}
                    {status === "completed"
                      ? "Sincronizado"
                      : status === "failed"
                        ? "Falha na transferência"
                        : "Pendente"}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending || !data.client || status === "completed"}
                    onClick={() =>
                      void run({ action: "sync", version: doc.id }, "Documento sincronizado.")
                    }
                  >
                    Sincronizar
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p>Nenhum documento no CRM.</p>
        )}
      </fieldset>
      <fieldset className="flex flex-wrap gap-4 rounded-lg border p-4">
        <legend className="px-1 font-medium">Instituições</legend>
        {(Object.keys(banks) as Bank[]).map((bank) => (
          <label key={bank} className="flex gap-2">
            <input
              type="checkbox"
              checked={
                selected.includes(bank) || data.operations.some((op) => op.institution === bank)
              }
              disabled={
                !destination(
                  data.product,
                  bank,
                  catalog.data?.find((row) => row.id === bank)?.products ?? [],
                ) || data.operations.some((op) => op.institution === bank)
              }
              onChange={(event) =>
                select(
                  event.target.checked
                    ? [...selected, bank]
                    : selected.filter((item) => item !== bank),
                )
              }
            />
            {banks[bank]}{" "}
            {!destination(
              data.product,
              bank,
              catalog.data?.find((row) => row.id === bank)?.products ?? [],
            ) &&
              catalog.data &&
              " · Produto indisponível"}
          </label>
        ))}
      </fieldset>
      {catalog.error && <p role="alert">{catalog.error.message}</p>}
      <SharedBankReview
        draft={data.draft}
        official={data.product}
        key={lead + data.product}
        lead={lead}
        client={data.client}
        operations={data.operations}
        destinations={(catalog.data ?? []).flatMap((row) => {
          const op = data.operations.find((item) => item.institution === row.id);
          const product = destination(data.product, row.id, row.products);
          return product && !op?.proposal_id && (selected.includes(row.id) || op)
            ? [{ bank: row.id, product }]
            : [];
        })}
      />
      {(Object.keys(banks) as Bank[])
        .filter(
          (bank) =>
            selected.includes(bank) || data.operations.some((op) => op.institution === bank),
        )
        .map((bank) => (
          <BankPanel
            key={bank}
            lead={lead}
            bank={bank}
            operation={data.operations.find((op) => op.institution === bank)}
          />
        ))}
      {data.audit.length > 0 && (
        <details className="rounded-lg border p-4">
          <summary className="cursor-pointer font-medium">Histórico da integração</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {data.audit.map((entry) => (
              <li key={entry.id}>
                {new Date(entry.created_at).toLocaleString("pt-BR")} ·{" "}
                {entry.institution && banks[entry.institution] + " · "}
                {auditLabels[entry.action] ?? entry.action}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function BankPanel({
  lead,
  bank,
  operation,
}: {
  lead: string;
  bank: Bank;
  operation?: BankOperation;
}) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [by, setBy] = useState<"name" | "id">("name");
  const [candidates, setCandidates] = useState<z.infer<typeof proposal>[] | null>(null);
  const [candidate, setCandidate] = useState("");
  const [page, setPage] = useState(1);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const linked = operation?.proposal_id ?? "";
  const base = { lead, institution: bank };
  const details = useQuery({
    queryKey: ["bank-history", lead, bank, linked || candidate, page],
    enabled: !!(linked || candidate),
    queryFn: ({ signal }) =>
      bankCall<z.infer<typeof history>>(
        { ...base, action: "details", proposal: linked || candidate, page },
        signal,
      ),
  });
  const activeDetails = details.data?.items[0]?.current;
  async function run<T>(action: object, next?: (data: T) => void, success?: string) {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const result = await bankCall<T>({ ...base, ...action });
      next?.(result);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["bank-lead", lead] }),
        qc.invalidateQueries({ queryKey: ["bank-board"] }),
      ]);
      if (success) setMessage(success);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Integração indisponível.");
    } finally {
      setBusy(false);
    }
  }

  function doSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCandidate("");
    void run<{ items: typeof candidates }>({ action: "search", search, by }, (data) =>
      setCandidates(data.items),
    );
  }

  return (
    <section className="space-y-4 rounded-lg border p-4">
      <h3 className="font-semibold">{banks[bank]}</h3>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {operation && (
        <label className="flex items-center gap-2">
          Movimentação do card
          <select
            className={entryClass}
            value={operation.mode}
            disabled={busy}
            onChange={(event) => void run({ action: "mode", mode: event.target.value })}
          >
            <option value="automatic">Automática</option>
            <option value="manual">Manual</option>
          </select>
          <span>{STATUS_LABELS[operation.stage]}</span>
        </label>
      )}
      {linked ? (
        <div className="space-y-2">
          <p>Proposta vinculada · {linked}</p>
          <Button type="button" disabled variant="outline">
            Iniciar nova preparação
          </Button>
          <div className="flex flex-wrap items-end gap-2">
            <label>
              Motivo da desvinculação
              <input
                className={entryClass + " block"}
                value={reason}
                maxLength={300}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            <Button
              type="button"
              variant="outline"
              disabled={busy || reason.trim().length < 8}
              onClick={() =>
                void run(
                  { action: "unlink", proposal: linked, reason },
                  () => {
                    setCandidate("");
                    setReason("");
                    setPage(1);
                  },
                  "Vínculo removido.",
                )
              }
            >
              Desvincular proposta
            </Button>
          </div>
        </div>
      ) : (
        <details>
          <summary className="cursor-pointer font-medium">Vincular proposta existente</summary>
          <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={doSearch}>
            <label>
              Buscar por
              <select
                value={by}
                className={entryClass + " block"}
                onChange={(event) => setBy(event.target.value === "id" ? "id" : "name")}
              >
                <option value="name">Nome</option>
                <option value="id">ID bancário</option>
              </select>
            </label>
            <label>
              Busca
              <input
                className={entryClass + " block"}
                value={search}
                maxLength={120}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <Button type="submit" variant="outline" disabled={busy}>
              {search ? "Pesquisar" : "Sugerir pelo nome do lead"}
            </Button>
          </form>
          {candidates &&
            (candidates.length ? (
              <ul className="mt-2 space-y-1">
                {candidates.map((item) => (
                  <li key={item.proposal_id}>
                    <button
                      type="button"
                      className="text-sm underline"
                      onClick={() => {
                        setCandidate(item.proposal_id);
                        setPage(1);
                      }}
                    >
                      {item.customer.name ?? "Nome indisponível"} · {item.proposal_id} ·{" "}
                      {item.status.raw_status ?? "Sem status"}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Nenhuma proposta encontrada.</p>
            ))}
        </details>
      )}
      {(linked || candidate) && (
        <div className="space-y-2 rounded border p-3">
          <h4 className="font-medium">Detalhes e movimentações</h4>
          {details.isPending && <p>Consultando carteira…</p>}
          {details.error && <p role="alert">{details.error.message}</p>}
          {activeDetails && (
            <>
              <p>
                {activeDetails.customer.name} · {activeDetails.proposal_id} ·{" "}
                {activeDetails.status.raw_status ?? "Sem status"}
              </p>
              <p>
                Protocolo {activeDetails.source.protocol ?? "indisponível"} · Crédito solicitado{" "}
                {fmtBRL(Number(activeDetails.credit.requested_amount))}
              </p>
              <ul className="space-y-1 text-sm">
                {details.data?.items.map((item) => (
                  <li key={item.revision}>
                    {item.current.status.raw_status ?? "Sem status"} ·{" "}
                    {item.current.status.current_stage ?? "Etapa indisponível"}
                    {item.current.dates.updated_at &&
                      " · Movimentação no banco " + item.current.dates.updated_at}
                    {" · Detectada em " + new Date(item.occurred_at).toLocaleString("pt-BR")}
                  </li>
                ))}
              </ul>
              {page > 1 && (
                <Button type="button" variant="outline" size="sm" onClick={() => setPage(page - 1)}>
                  Mais recentes
                </Button>
              )}
              {details.data && details.data.total > page * 50 && (
                <Button type="button" variant="outline" size="sm" onClick={() => setPage(page + 1)}>
                  Mais antigas
                </Button>
              )}
              {!linked && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run<{ historyPending?: boolean }>(
                      { action: "link", proposal: candidate, confirmed: true },
                      (result) => {
                        setPage(1);
                        setMessage(
                          result.historyPending
                            ? "Vínculo confirmado. Histórico pendente de reconciliação."
                            : "Vínculo confirmado.",
                        );
                      },
                    )
                  }
                >
                  Confirmar vínculo com esta proposta
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
