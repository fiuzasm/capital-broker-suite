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
  review,
  type Bank,
  type BankOperation,
} from "@/lib/bank-integration/contract";
import { fmtBRL, STATUS_LABELS } from "@/lib/format";

type LeadState = {
  client: string | null;
  requiresCpf: boolean;
  operations: BankOperation[];
  transfers: { document_version_id: string; status: string }[];
  audit: { id: number; institution?: Bank; action: string; source: string; created_at: string }[];
};
type Catalog = { id: Bank; name: string; products: string[] };
type DocumentVersion = { id: string; name: string };
type BankForm = z.infer<typeof form> & {
  defaults: Record<string, string>;
  documents: { id: string; available: boolean; metadata?: { name?: string }; path: string[] }[];
  checklist: {
    status: string;
    items: { id: string; state: string; rule: { document_type: string } }[];
  };
};
type Progress = { prepared: z.infer<typeof job> | null; preview: z.infer<typeof job> | null };
const products: Record<string, string> = {
  HOME_EQUITY: "Home Equity",
  AUTO_EQUITY: "Auto Equity",
  REAL_ESTATE_FINANCING: "Financiamento imobiliário",
  GALLERIA_FINANCING_50_LTV: "Financiamento imobiliário até 50% de LTV",
  GALLERIA_CREDIT_LIMIT: "Limite de crédito",
};
const progressLabels: Record<string, string> = {
  queued: "Na fila",
  running: "Em execução",
  completed: "Concluída",
  failed: "Falhou",
};
const auditLabels: Record<string, string> = {
  link: "Vínculo confirmado",
  unlink: "Vínculo removido",
  folder: "Pasta Nextcloud selecionada",
  stage: "Etapa comercial atualizada",
  mode: "Modo do card atualizado",
  preview: "Prévia solicitada",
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
      <Button type="button" variant="outline" disabled>
        Enviar proposta bancária
      </Button>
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
              disabled={data.operations.some((op) => op.institution === bank)}
              onChange={(event) =>
                select(
                  event.target.checked
                    ? [...selected, bank]
                    : selected.filter((item) => item !== bank),
                )
              }
            />
            {banks[bank]}
          </label>
        ))}
      </fieldset>
      {catalog.error && <p role="alert">{catalog.error.message}</p>}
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
            client={data.client}
            catalog={catalog.data?.find((entry) => entry.id === bank)}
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
  client,
  catalog,
}: {
  lead: string;
  bank: Bank;
  operation?: BankOperation;
  client: string | null;
  catalog?: Catalog;
}) {
  const qc = useQueryClient();
  const [product, setProduct] = useState(operation?.product ?? "");
  const [edits, edit] = useState<Record<string, string>>({});
  const [pickedDocs, setDocs] = useState<string[] | null>(null);
  const [analyze, setAnalyze] = useState(false);
  const [validated, setValidated] = useState<z.infer<typeof review> | null>(null);
  const [ltv, setLtv] = useState<Record<string, unknown> | null>(null);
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
  const canPrepare = !linked && !!product && !!client;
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
  const fields = useQuery({
    queryKey: ["bank-form", lead, bank, product, client],
    enabled: !linked && !!product,
    queryFn: ({ signal }) => bankCall<BankForm>({ ...base, action: "form", product }, signal),
  });
  const progress = useQuery({
    queryKey: ["bank-progress", lead, bank, operation?.preparation_id, operation?.preview_id],
    enabled: !linked && !!operation?.preparation_id,
    queryFn: ({ signal }) => bankCall<Progress>({ ...base, action: "progress" }, signal),
    refetchInterval: (entry) =>
      [entry.state.data?.prepared, entry.state.data?.preview].some(
        (item) => item?.status === "queued" || item?.status === "running",
      )
        ? 2500
        : false,
  });
  const ready = progress.data?.prepared?.status === "completed" && operation?.product === product;
  const activeDetails = details.data?.items[0]?.current;
  const result = progress.data?.preview?.result;
  const defaults = fields.data?.defaults ?? {};
  const preparedDocs = progress.data?.prepared?.result?.documents;
  const docs =
    pickedDocs ?? (Array.isArray(preparedDocs) ? preparedDocs.map((item) => String(item.id)) : []);
  const bankFields = fields.data?.fields ?? [];
  const possible = (field: z.infer<typeof form>["fields"][number] | undefined, initial: string) => {
    if (!field?.options?.length || field.options.includes(initial)) return initial;
    return (
      field.options.find(
        (option) =>
          option.localeCompare(initial, "pt-BR", { sensitivity: "base" }) === 0 ||
          field.form?.options[option]?.localeCompare(initial, "pt-BR", { sensitivity: "base" }) ===
            0,
      ) ?? ""
    );
  };
  const suggestions = progress.data?.prepared?.result?.candidates as
    Record<string, { value?: string }[]> | undefined;
  function value(key: string) {
    const field = bankFields.find((item) => item.key === key);
    return (
      edits[key] ??
      possible(
        field,
        defaults[key] ??
          (field?.form ? defaults[field.form.key] : undefined) ??
          (suggestions?.[key]?.length === 1 ? suggestions[key][0].value : undefined) ??
          "",
      )
    );
  }
  const visibleFields =
    fields.data?.fields.filter((field) => {
      if (!field.when) return true;
      const [key, choices] = field.when;
      return (Array.isArray(choices) ? choices : [choices]).includes(value(key));
    }) ?? [];
  const values = Object.fromEntries(
    visibleFields.map(({ key }) => [key, value(key)]).filter(([, v]) => v),
  );
  const ltvValues = {
    ...Object.fromEntries(
      visibleFields
        .filter((field) => field.form && value(field.key))
        .map((field) => [field.form!.key, value(field.key)]),
    ),
    ...values,
  };
  const reviewData = { values, attachments: docs };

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

  function updateField(key: string, value: string) {
    edit((old) => ({ ...old, [key]: value }));
    setValidated(null);
    setLtv(null);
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
      {!linked && (
        <>
          <label className="block">
            Modalidade
            <select
              className={entryClass + " block"}
              value={product}
              onChange={(event) => {
                setProduct(event.target.value);
                edit({});
                setDocs([]);
                setValidated(null);
                setLtv(null);
              }}
            >
              <option value="">Selecione</option>
              {catalog?.products.map((item) => (
                <option value={item} key={item}>
                  {products[item] ?? item}
                </option>
              ))}
            </select>
          </label>
          {fields.error && <p role="alert">{fields.error.message}</p>}
          {fields.data && (
            <>
              <p className="text-sm">{fields.data.portal_limit}</p>
              <details open>
                <summary className="cursor-pointer font-medium">Dados da revisão</summary>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {visibleFields.map((field) => (
                    <label key={field.key} className="text-sm">
                      {field.label}
                      {field.required && " *"}
                      {field.options?.length ? (
                        <select
                          className={entryClass + " block w-full"}
                          value={value(field.key)}
                          onChange={(event) => updateField(field.key, event.target.value)}
                        >
                          <option value="">Selecione</option>
                          {field.options.map((choice) => (
                            <option key={choice}>{choice}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          className={entryClass + " block w-full"}
                          value={value(field.key)}
                          type={field.type === "date" ? "date" : "text"}
                          onChange={(event) => updateField(field.key, event.target.value)}
                        />
                      )}
                    </label>
                  ))}
                </div>
              </details>
              <fieldset className="space-y-2">
                <legend className="font-medium">Documentos da revisão</legend>
                {fields.data.documents
                  .filter((doc) => doc.available)
                  .map((doc) => (
                    <label className="flex gap-2 text-sm" key={doc.id}>
                      <input
                        type="checkbox"
                        checked={docs.includes(doc.id)}
                        onChange={(event) => {
                          setDocs(
                            event.target.checked
                              ? [...docs, doc.id]
                              : docs.filter((id) => id !== doc.id),
                          );
                          setValidated(null);
                        }}
                      />
                      {doc.metadata?.name ?? doc.path.at(-1)}
                    </label>
                  ))}
                {fields.data.checklist.items.map((item) => (
                  <p key={item.id} className="text-sm">
                    {item.rule.document_type} ·{" "}
                    {item.state === "available"
                      ? "Disponível"
                      : item.state === "not_found"
                        ? "Pendente"
                        : "Requisito a confirmar"}
                  </p>
                ))}
                <label className="flex gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={analyze}
                    onChange={(event) => setAnalyze(event.target.checked)}
                  />
                  Analisar os documentos selecionados com o motor
                </label>
              </fieldset>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={!canPrepare || busy || docs.length > 50}
                  onClick={() =>
                    void run(
                      { action: "prepare", product, attachments: docs, analyzeDocuments: analyze },
                      () => {
                        setValidated(null);
                        setLtv(null);
                      },
                      "Preparação registrada.",
                    )
                  }
                >
                  Iniciar preparação
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!ready || busy || product === "AUTO_EQUITY"}
                  onClick={() =>
                    void run<{ results: Record<Bank, Record<string, unknown>> }>(
                      { action: "ltv", ...reviewData, values: ltvValues },
                      (response) => setLtv(response.results[bank]),
                    )
                  }
                >
                  Analisar LTV
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!ready || busy}
                  onClick={() =>
                    void run<z.infer<typeof review>>(
                      { action: "validate", ...reviewData },
                      setValidated,
                    )
                  }
                >
                  Validar dados
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={
                    !ready ||
                    busy ||
                    !validated ||
                    Object.keys(validated.pending).length > 0 ||
                    !fields.data.preview_available
                  }
                  onClick={() =>
                    validated &&
                    void run(
                      { action: "preview", revision: validated.revision, ...reviewData },
                      undefined,
                      "Prévia enfileirada.",
                    )
                  }
                >
                  Executar prévia Selenium
                </Button>
              </div>
            </>
          )}
          {progress.error && <p role="alert">{progress.error.message}</p>}
          {progress.data?.prepared && (
            <p>
              Preparação · {progressLabels[progress.data.prepared.status]}{" "}
              {progress.data.prepared.error}
            </p>
          )}
          {ltv && <LtvResult result={ltv} />}
          {validated && (
            <ul className="space-y-1 text-sm">
              {Object.keys(validated.pending).length ? (
                Object.entries(validated.pending).map(([field, reason]) => (
                  <li key={field}>
                    {visibleFields.find((entry) => entry.key === field)?.label ?? field} ·{" "}
                    {reason.replaceAll("_", " ")}
                  </li>
                ))
              ) : (
                <li>Revisão validada.</li>
              )}
            </ul>
          )}
          {progress.data?.preview && (
            <p>
              Prévia · {progressLabels[progress.data.preview.status]} {progress.data.preview.error}
            </p>
          )}
          {result && (
            <ul className="space-y-1 text-sm">
              {Array.isArray(result.verified_fields) && (
                <li>{result.verified_fields.length} campos verificados</li>
              )}
              {Object.entries(result.field_errors ?? {}).map(([key, text]) => (
                <li key={key}>
                  {visibleFields.find((entry) => entry.key === key)?.label ?? key} · {String(text)}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function LtvResult({ result }: { result: Record<string, unknown> }) {
  const labels: Record<string, string> = {
    within_limit: "Dentro do limite",
    above_limit: "Acima do limite",
    adjustment_recommended: "Ajuste recomendado",
    ineligible: "Fora dos critérios",
    rule_unverified: "Regra a confirmar",
    incomplete: "Dados incompletos",
    eligible: "Enquadrado",
  };
  const ratio = result.current_ltv ?? result.indicative_ltv;
  return (
    <dl className="space-y-1 text-sm">
      <div>
        <dt className="inline font-medium">Enquadramento </dt>
        <dd className="inline">
          {labels[String(result.status)] ?? String(result.status ?? "").replaceAll("_", " ")}
        </dd>
      </div>
      {ratio != null && (
        <div>
          <dt className="inline font-medium">LTV </dt>
          <dd className="inline">
            {(100 * Number(ratio)).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%
          </dd>
        </div>
      )}
      {result.max_credit != null && (
        <div>
          <dt className="inline font-medium">Crédito máximo </dt>
          <dd className="inline">{fmtBRL(Number(result.max_credit))}</dd>
        </div>
      )}
    </dl>
  );
}
