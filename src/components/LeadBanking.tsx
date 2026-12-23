import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  ClipboardCheck,
  Cloud,
  Contact,
  Play,
  Workflow,
} from "lucide-react";
import { Skeleton } from "./ui/skeleton";
import { SharedBankReview } from "./SharedBankReview";
import { destination } from "@/lib/bank-integration/shared-form";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { Button } from "@/components/ui/button";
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
  submission?: { available: boolean; job: z.infer<typeof job> | null } | null;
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
  submission_authorized: "Envio real autorizado",
  submission: "Envio real solicitado",
  cashme_draft: "Rascunho CashMe solicitado",
  cashme_draft_authorized: "Gravação de rascunho CashMe autorizada",
  prepare: "Preparação iniciada",
};
const entryClass = "rounded-md border bg-background px-2 py-1.5 text-sm";

const steps = [
  { label: "Instituições", icon: Building2 },
  { label: "Dados", icon: Contact },
  { label: "Documentos", icon: Cloud },
  { label: "Revisão", icon: ClipboardCheck },
  { label: "Prévias", icon: Play },
];

export function LeadBanking({
  lead,
  documents,
  summary,
  openDocuments,
}: {
  lead: string;
  documents: DocumentVersion[];
  summary?: {
    name: string;
    amount?: number | null;
    collateral?: string | null;
    modality?: string | null;
  };
  openDocuments?: () => void;
}) {
  const qc = useQueryClient();
  const state = useQuery({
    queryKey: ["bank-lead", lead],
    queryFn: ({ signal }) => bankCall<LeadState>({ action: "load", lead }, signal),
  });
  const catalog = useQuery({
    queryKey: ["bank-catalog"],
    retry: false,
    queryFn: ({ signal }) => bankCall<Catalog[]>({ action: "catalog" }, signal),
  });
  const [selection, setSelection] = useState<Partial<Record<Bank, boolean>>>({});
  const [step, setStep] = useState(0);
  const [visited, setVisited] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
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
  function go(index: number) {
    const started = performance.now();
    setVisited((current) => Math.max(current, index));
    setStep(index);
    requestAnimationFrame(() => {
      const heading = document.getElementById("bank-step-heading");
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: "nearest" });
      performance.measure("bank-integration:step-feedback", {
        start: started,
        end: performance.now(),
      });
    });
  }
  if (state.isPending)
    return (
      <div aria-label="Carregando integração bancária" role="status" className="space-y-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  if (!state.data) return <p role="alert">{state.error?.message}</p>;
  const data = state.data;
  const operations = new Map(
    data.operations.filter((op) => op.active !== false).map((op) => [op.institution, op]),
  );
  const institutions = (Object.keys(banks) as Bank[]).map((bank) => {
    const operation = operations.get(bank);
    const product = destination(
      data.product,
      bank,
      catalog.data?.find((row) => row.id === bank)?.products ?? [],
    );
    const linked = Boolean(operation?.proposal_id);
    const included = !!product && !linked && (selection[bank] ?? Boolean(operation));
    return { bank, operation, product, linked, included };
  });
  const targets = institutions.flatMap(({ bank, product, included }) =>
    product && included ? [{ bank, product }] : [],
  );
  const synced = documents.filter((doc) =>
    data.transfers.some(
      (entry) => entry.document_version_id === doc.id && entry.status === "completed",
    ),
  ).length;
  return (
    <section className="space-y-5">
      <header className="rounded-2xl border bg-card p-4 sm:p-6">
        <h2 className="text-xl font-semibold tracking-tight">Integração bancária</h2>
        <nav aria-label="Etapas da integração" className="mt-4">
          <ol className="grid grid-cols-5 gap-1 sm:gap-3">
            {steps.map(({ label, icon: Icon }, index) => (
              <li key={label} className="min-w-0">
                <button
                  type="button"
                  aria-current={step === index ? "step" : undefined}
                  disabled={index > visited || (index > 0 && !targets.length)}
                  onClick={() => go(index)}
                  className="flex w-full flex-col items-center gap-1 rounded-lg px-0.5 py-1.5 text-center text-[10px] font-medium text-muted-foreground transition-colors duration-200 enabled:hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none sm:flex-row sm:gap-2 sm:px-2 sm:text-left sm:text-sm"
                >
                  <span
                    className={`grid size-8 shrink-0 place-items-center rounded-full border sm:size-9 ${index === step ? "border-foreground bg-foreground text-background" : index < step ? "border-gold bg-gold/20 text-foreground" : "bg-background"}`}
                  >
                    {index < step ? (
                      <Check className="size-4" aria-hidden="true" />
                    ) : (
                      <Icon className="size-4" strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </span>
                  <span className="break-words">{label}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
      </header>
      <div className="space-y-4">
        <div
          key={step}
          className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200"
        >
          <h3
            id="bank-step-heading"
            tabIndex={-1}
            className="mb-3 text-lg font-semibold outline-none"
          >
            {
              [
                "Selecionar instituições",
                "Conferir e completar dados",
                "Documentos do cliente",
                "Revisar instituições",
                "Executar e acompanhar prévias",
              ][step]
            }
          </h3>
          {step === 0 && (
            <div className="space-y-4">
              <dl className="grid grid-cols-2 gap-4 rounded-xl border bg-card p-4 text-sm lg:grid-cols-3 xl:grid-cols-6">
                {Object.entries({
                  Cliente: summary?.name,
                  Produto: data.product ? products[data.product] : undefined,
                  Modalidade: summary?.modality,
                  "Crédito solicitado":
                    summary?.amount == null ? undefined : fmtBRL(summary.amount),
                  Garantia: summary?.collateral,
                  Integração: data.operations.length ? "Em acompanhamento" : "Sem operações",
                }).map(([key, value]) => (
                  <div key={key} className="min-w-0">
                    <dt className="text-xs text-muted-foreground">{key}</dt>
                    <dd className="mt-0.5 break-words font-medium">{value || "—"}</dd>
                  </div>
                ))}
              </dl>
              {!data.product && (
                <p role="status" className="text-sm">
                  Confirme o produto no cadastro do lead.
                </p>
              )}
              {catalog.error && (
                <p role="alert" className="text-destructive">
                  {catalog.error.message}
                </p>
              )}
              {catalog.isPending ? (
                <Skeleton className="h-32" />
              ) : (
                <fieldset className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  <legend className="sr-only">Instituições</legend>
                  {institutions.map(({ bank, product, linked, included }) => (
                    <label
                      key={bank}
                      className={`flex min-w-0 items-start gap-3 rounded-xl border bg-card p-4 transition-colors duration-200 motion-reduce:transition-none ${included ? "border-gold bg-gold/10" : ""} ${product && !linked ? "cursor-pointer hover:border-gold" : "opacity-75"}`}
                    >
                      <input
                        type="checkbox"
                        className="mt-1 size-4 accent-gold"
                        checked={linked || included}
                        disabled={!product || linked}
                        onChange={(event) => {
                          const checked = event.currentTarget.checked;
                          setSelection((previous) => ({ ...previous, [bank]: checked }));
                        }}
                      />
                      <span className="min-w-0">
                        <span className="block font-semibold">{banks[bank]}</span>
                        <span className="mt-1 block text-sm text-muted-foreground">
                          {linked
                            ? "Proposta vinculada"
                            : product
                              ? products[product]
                              : "Produto incompatível"}
                        </span>
                        {product && !linked && (
                          <span className="mt-2 block text-xs font-medium">
                            {included ? "Selecionada · conferir dados" : "Disponível para seleção"}
                          </span>
                        )}
                      </span>
                    </label>
                  ))}
                </fieldset>
              )}
            </div>
          )}
        </div>
        {step === 2 && (
          <section className="space-y-3 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold">
                  {data.client ? "Pasta vinculada · Nextcloud" : "Pasta ainda não vinculada"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {documents.length} no CRM · {synced} sincronizados com o Nextcloud
                </p>
              </div>
              {openDocuments && (
                <Button type="button" variant="outline" onClick={openDocuments}>
                  {data.client ? "Ver documentos" : "Configurar pasta na ficha"}
                </Button>
              )}
            </div>
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            {message && (
              <p role="status" className="text-sm">
                {message}
              </p>
            )}
            {documents.length > 0 && (
              <details>
                <summary className="cursor-pointer text-sm font-medium">
                  Arquivos registrados no CRM
                </summary>
                <ul className="mt-2 divide-y">
                  {documents.map((doc) => {
                    const status = data.transfers.find(
                      (entry) => entry.document_version_id === doc.id,
                    )?.status;
                    return (
                      <li
                        key={doc.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                      >
                        <span className="min-w-0 break-all">
                          {doc.name} ·{" "}
                          {status === "completed"
                            ? "Sincronizado"
                            : status === "failed"
                              ? "Falha na transferência"
                              : "Pendente"}
                        </span>
                        {status !== "completed" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={pending || !data.client}
                            onClick={() =>
                              void run(
                                { action: "sync", version: doc.id },
                                "Documento sincronizado.",
                              )
                            }
                          >
                            Sincronizar
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </details>
            )}
          </section>
        )}
        {data.operations
          .filter((op) => op.active === false)
          .map((op) => (
            <section className="rounded-xl border bg-card p-4" key={op.id}>
              <h3 className="font-medium">
                {banks[op.institution]} · {op.proposal_id}
              </h3>
              <p className="text-sm text-muted-foreground">Operação histórica</p>
              <ExistingBankHistory lead={lead} operation={op} />
            </section>
          ))}
        <SharedBankReview
          draft={data.draft}
          official={data.product}
          key={lead + data.product}
          lead={lead}
          client={data.client}
          operations={data.operations.filter((op) => op.active !== false)}
          destinations={targets}
          step={step}
          onEdit={() => go(1)}
        />
      </div>
      <footer className="flex items-center justify-between gap-2 rounded-xl border bg-card p-3 shadow-sm xl:sticky xl:bottom-0 xl:z-10">
        <Button type="button" variant="ghost" onClick={() => go(step - 1)} disabled={step === 0}>
          <ArrowLeft aria-hidden="true" /> Voltar
        </Button>
        <span className="hidden text-xs text-muted-foreground sm:inline">
          Etapa {step + 1} de {steps.length}
        </span>
        {step < 4 ? (
          <Button type="button" onClick={() => go(step + 1)} disabled={!targets.length}>
            {step === 3 ? "Acompanhar prévias" : "Continuar"} <ArrowRight aria-hidden="true" />
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">
            Envio real exige confirmação administrativa
          </span>
        )}
      </footer>
      <details className="rounded-xl border bg-card p-4">
        <summary className="cursor-pointer font-semibold">
          <Workflow className="mr-2 inline size-4" aria-hidden="true" />
          Operações e acompanhamento
        </summary>
        <div className="mt-3 grid gap-3 lg:grid-cols-3">
          {institutions.map(({ bank, operation }) => (
            <BankPanel key={bank} lead={lead} bank={bank} operation={operation} />
          ))}
        </div>
      </details>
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
  const [historyOpen, setHistoryOpen] = useState(false);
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
    enabled: Boolean(candidate || (linked && historyOpen)),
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
      {!operation && <p className="text-sm text-muted-foreground">Sem operação registrada</p>}
      {linked ? (
        <div className="space-y-2">
          <p>Proposta vinculada · {linked}</p>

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
        <details
          open={historyOpen || Boolean(candidate)}
          onToggle={(event) => setHistoryOpen(event.currentTarget.open)}
          className="space-y-2 rounded border p-3"
        >
          <summary className="cursor-pointer font-medium">Detalhes e movimentações</summary>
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
                {activeDetails.credit.requested_amount
                  ? fmtBRL(Number(activeDetails.credit.requested_amount))
                  : "indisponível"}
              </p>
              {operation?.import_context?.participants && (
                <PortalMovements lead={lead} operation={operation} />
              )}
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
        </details>
      )}
    </section>
  );
}

function ExistingBankHistory({ lead, operation }: { lead: string; operation: BankOperation }) {
  const cache = useQueryClient();
  const [page, setPage] = useState(0);
  const history = useQuery({
    queryKey: ["bank-historical", operation.id, page],
    enabled: page > 0,
    queryFn: () =>
      bankCall<{
        items: {
          revision: number;
          occurred_at: string;
          current: {
            status: {
              raw_status: string | null;
              current_stage: string | null;
              substage: string | null;
            };
          };
        }[];
        total: number;
      }>({
        action: "details",
        lead,
        institution: operation.institution,
        proposal: operation.proposal_id,
        page,
      }),
  });
  return (
    <div className="space-y-2 text-sm">
      <p>{operation.bank_data.raw_status ?? "Status indisponível"}</p>
      {page > 0 && <PortalMovements lead={lead} operation={operation} />}
      <label>
        Modo do card{" "}
        <select
          value={operation.mode}
          onChange={async (event) => {
            try {
              await bankCall({
                action: "mode",
                lead,
                institution: operation.institution,
                operation: operation.id,
                mode: event.target.value,
              });
              await cache.invalidateQueries({ queryKey: ["bank-lead", lead] });
              await cache.invalidateQueries({ queryKey: ["bank-board"] });
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Falha ao atualizar o modo.");
            }
          }}
        >
          <option value="automatic">Automático</option>
          <option value="manual">Manual</option>
        </select>
      </label>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page === 1}
          onClick={() => setPage(page ? page - 1 : 1)}
        >
          {page ? "Anterior" : "Ver histórico"}
        </Button>
        {page > 0 && (
          <Button
            variant="outline"
            size="sm"
            disabled={page * 50 >= (history.data?.total ?? 0)}
            onClick={() => setPage(page + 1)}
          >
            Seguinte
          </Button>
        )}
      </div>
      {page > 0 && history.isFetching && <Skeleton className="h-10" />}
      {page > 0 && history.error && <p role="alert">{history.error.message}</p>}
      <ul>
        {history.data?.items.map((entry) => (
          <li key={entry.revision}>
            {new Date(entry.occurred_at).toLocaleString("pt-BR")} ·{" "}
            {Object.values(entry.current.status).filter(Boolean).join(" · ")}
          </li>
        ))}
      </ul>
    </div>
  );
}

function PortalMovements({ lead, operation }: { lead: string; operation: BankOperation }) {
  const [page, setPage] = useState(1);
  const history = useQuery({
    queryKey: ["bank-portal-movements", operation.id, page],
    queryFn: () =>
      bankCall<{
        total: number;
        items: { title: string; description: string | null; occurred_at: string | null }[];
      }>({
        action: "portfolioMovements",
        lead,
        institution: operation.institution,
        proposal: operation.proposal_id,
        page,
      }),
    retry: false,
  });
  return (
    <section className="space-y-1 border-t pt-2 text-sm">
      <h4 className="font-medium">Movimentações registradas no portal</h4>
      {history.isFetching && <Skeleton className="h-8" />}
      {history.error && <p role="alert">{history.error.message}</p>}
      {history.data && !history.data.total && (
        <p>O portal não forneceu movimentações para esta operação.</p>
      )}
      <ul>
        {history.data?.items.map((movement, index) => (
          <li key={index} className="py-1">
            {movement.occurred_at && <time>{movement.occurred_at} · </time>}
            {movement.title}
            {movement.description && (
              <p className="text-muted-foreground">{movement.description}</p>
            )}
          </li>
        ))}
      </ul>
      {(history.data?.total ?? 0) > 50 && (
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Mais recentes
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={page * 50 >= (history.data?.total ?? 0)}
            onClick={() => setPage(page + 1)}
          >
            Mais antigas
          </Button>
        </div>
      )}
      {!!operation.import_context?.participants?.length && (
        <p>
          Participantes ·{" "}
          {operation.import_context.participants
            .map((participant) => participant.role + " · " + participant.name)
            .join(" / ")}
        </p>
      )}
    </section>
  );
}
