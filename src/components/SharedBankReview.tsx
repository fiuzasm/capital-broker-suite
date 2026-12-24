import { BankSubmissionDialog } from "./BankSubmissionDialog";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, ChevronDown, Cloud, Loader2, Monitor, Play } from "lucide-react";
import { Input } from "./ui/input";
import { Badge } from "./ui/badge";
import { Skeleton } from "./ui/skeleton";
import {
  fieldIssue,
  fieldPayload,
  fieldText,
  inputDraft,
} from "@/lib/bank-integration/field-format";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { bankCall } from "@/lib/bank-integration/browser";
import { banks, type Bank, type BankOperation, type review } from "@/lib/bank-integration/contract";
import {
  bankValue,
  canonicalOption,
  sharedKey,
  sellerDocumentValues,
  visibleFields,
  type Field,
  type Values,
} from "@/lib/bank-integration/shared-form";
import type { BankForm, Progress } from "./LeadBanking";
import type { z } from "zod";

type Target = { bank: Bank; product: string };
type Checked = {
  signature: string;
  review: z.infer<typeof review>;
  analysis?: string;
  ltv: Record<string, unknown> | null;
};
type Props = {
  official: string | null;
  draft: { edits: Values; documents: string[]; revision: number } | null;
  lead: string;
  client: string | null;
  operations: BankOperation[];
  destinations: Target[];
  step: number;
  onEdit: () => void;
};
const progressLabels: Record<string, string> = {
  queued: "Na fila",
  running: "Em execução",
  completed: "Concluída",
  failed: "Falhou",
};
const inputClass = "mt-1 block w-full rounded-md border bg-background px-3 py-2 text-sm";
const galleriaPhases: Record<string, string> = {
  PORTAL_AUTHENTICATED: "Carteira autenticada",
  OPEN_REGISTRATION: "Abrindo o cadastro e reservando o número de contrato…",
  FILL_FIRST_STEP: "Preenchendo Dados Iniciais…",
  ADVANCE_TO_NEXT_STEP: "Avançando para Dados da Garantia…",
  FILL_ADDITIONAL_STEPS: "Preenchendo os dados da operação e do imóvel…",
  FINAL_REVIEW: "Conferindo o formulário final…",
  STOP_BEFORE_SUBMISSION: "Prévia interrompida antes do cadastro definitivo. Proposta não enviada.",
};

function LiveView({
  lead,
  bank,
  id,
  fields,
  phase,
  queued,
  open,
  onToggle,
}: {
  lead: string;
  bank: Bank;
  id: string;
  fields: Field[];
  phase?: unknown;
  queued: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const waiting = queued || phase === "starting";
  const image = useQuery({
    queryKey: ["bank-live", lead, bank, id],
    enabled: open && !waiting,
    gcTime: 0,
    retry: false,
    refetchInterval: 1500,
    queryFn: ({ signal }) =>
      bankCall<{ image: string; field: string | null; at: number }>(
        { action: "frame", lead, institution: bank, job: id },
        signal,
      ),
  });
  return (
    <div>
      <Button variant="outline" onClick={onToggle} aria-expanded={open}>
        <Monitor aria-hidden="true" />{" "}
        {open ? "Fechar visualização" : "Visualizar navegador ao vivo"}
      </Button>
      {open && (
        <div aria-live="off">
          {bank === "galleria" && typeof phase === "string" && galleriaPhases[phase] && (
            <p role="status">{galleriaPhases[phase]}</p>
          )}
          {bank === "cashme" && phase === "waiting_document" && (
            <p role="status">Aguardando a consulta do CPF ou CNPJ na CashMe…</p>
          )}
          {bank === "cashme" && phase === "checking_fields" && (
            <p role="status">Conferindo os campos após a consulta…</p>
          )}
          {phase === "UPLOADING_DOCUMENTS" && (
            <p role="status">Anexando os documentos revisados no portal…</p>
          )}
          {phase === "opening_portal" && <p role="status">Abrindo o portal oficial Galleria…</p>}
          {phase === "checking_portfolio" && <p role="status">Conferindo a carteira Galleria…</p>}
          {phase === "authenticating" && (
            <p role="status">
              {bank === "cashme"
                ? "Autenticando na CashMe…"
                : "Autenticando no portal " + banks[bank] + "…"}{" "}
            </p>
          )}
          {queued ? (
            <p role="status">Na fila. O navegador abrirá quando chegar a vez desta execução.</p>
          ) : phase === "starting" ? (
            <p role="status">Abrindo o navegador da automação…</p>
          ) : image.error ? (
            <p role="status">A execução continua. Reconectando à imagem do navegador…</p>
          ) : image.data ? (
            <>
              <img
                className="mt-2 w-full rounded border"
                alt={"Navegador da prévia " + banks[bank]}
                src={"data:image/jpeg;base64," + image.data.image}
              />
              <p>
                {fields.find((f) => f.key === image.data.field)?.label ?? "Navegação"} ·{" "}
                {new Date(image.data.at * 1000).toLocaleTimeString("pt-BR")}
              </p>
            </>
          ) : (
            <p>Conectando à prévia…</p>
          )}
        </div>
      )}
    </div>
  );
}
export function SharedBankReview({
  lead,
  client,
  operations,
  destinations,
  draft,
  official,
  step,
  onEdit,
}: Props) {
  const qc = useQueryClient();
  const [edits, setEdits] = useState<Values>(draft?.edits ?? {});
  const [selectedDocs, setDocs] = useState<string[]>(draft?.documents ?? []);
  const [revision, setRevision] = useState(draft?.revision ?? 0);
  const [saveError, setSaveError] = useState("");
  const [analyze, setAnalyze] = useState(false);
  const [checks, setChecks] = useState<Partial<Record<Bank, Checked>>>({});
  const [messages, setMessages] = useState<Partial<Record<Bank, string>>>({});
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [activeView, setActiveView] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (step === 3) performance.mark("bank-review:commit");
  });
  const context = useQuery({
    queryKey: ["bank-form", lead, "context", client],
    enabled: step > 0 && destinations.length > 0,
    staleTime: 60_000,
    queryFn: ({ signal }) =>
      bankCall<
        Pick<BankForm, "defaults" | "documents"> & {
          folder?: { status: string; path: string[] } | null;
        }
      >(
        {
          action: "formContext",
          lead,
        },
        signal,
      ),
  });
  const forms = useQueries({
    queries: destinations.map(({ bank, product }) => ({
      queryKey: ["bank-form", lead, bank, product, client],
      staleTime: 60_000,
      enabled: step > 0,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        bankCall<
          Pick<
            BankForm,
            | "checklist"
            | "fields"
            | "preview_available"
            | "sfi_draft_available"
            | "sfi_participant_draft_available"
            | "portal_limit"
          >
        >({ action: "form", lead, institution: bank, product, sharedContext: true }, signal),
    })),
  });
  const progress = useQueries({
    queries: destinations.map(({ bank }) => {
      const op = operations.find((x) => x.institution === bank);
      return {
        queryKey: ["bank-progress", lead, bank],
        enabled: step > 0 && !!op?.preparation_id,
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          bankCall<Progress>({ action: "progress", lead, institution: bank }, signal),
        refetchInterval: (q: { state: { data?: Progress } }) =>
          !q.state.data ||
          [
            q.state.data.prepared,
            q.state.data.preview,
            q.state.data.draft,
            q.state.data.submission?.job,
          ].some((j) => j && ["queued", "running"].includes(j.status))
            ? 2000
            : (false as const),
      };
    }),
  });
  const defaults: Values = {};
  const candidates = new Map<string, Set<string>>();
  for (const [index, query] of forms.entries()) {
    const schema = query.data;
    if (!schema || !context.data) continue;
    for (const field of schema.fields) {
      const key = sharedKey(field, { ...defaults, ...edits });
      const initial =
        context.data.defaults[key] ??
        (field.form?.key === key && field.form?.key !== "property_purchase_price"
          ? context.data.defaults[field.key]
          : undefined);
      if (initial !== undefined) defaults[key] = canonicalOption(field, initial);
      const result = progress[index]?.data?.prepared?.result?.candidates as
        | Record<
            string,
            { value: string; requires_confirmation?: boolean; verify_current?: boolean }[]
          >
        | undefined;
      for (const item of result?.[field.key] ?? []) {
        if (item.requires_confirmation || item.verify_current) continue;
        const set = candidates.get(key) ?? new Set<string>();
        set.add(canonicalOption(field, item.value));
        candidates.set(key, set);
      }
    }
  }
  for (const [key, set] of candidates)
    if (!Object.hasOwn(defaults, key) && set.size === 1 && key !== "property_area")
      defaults[key] = [...set][0];
  const common: Values = {
    ...defaults,
    ...edits,
    galleria_responsible: "Ferreira Costa Capital LTDA",
  };
  const numberConflict =
    !Object.hasOwn(edits, "property_number") &&
    Boolean(defaults.property_number) &&
    common.no_number === "Sim";
  if (numberConflict) common.no_number = "";
  const controls = new Map<
    string,
    {
      label: string;
      type: string;
      group: string;
      required: boolean;
      choices: Set<string>;
      banks: Bank[];
    }
  >();
  const documents = new Map<string, string>();
  const rows = destinations.map(({ bank, product }, index) => {
    const bankSchema = forms[index].data;
    const schema = bankSchema && context.data ? { ...bankSchema, ...context.data } : undefined;
    const op = operations.find((item) => item.institution === bank);
    const fields = visibleFields(schema?.fields ?? [], common);
    for (const f of fields) {
      const key = sharedKey(f, common);
      const item = controls.get(key) ?? {
        label: key === f.form?.variant?.key ? f.form.variant.label : (f.form?.label ?? f.label),
        type: key === "cpf" || key === "cnpj" ? key : f.type,
        group: groupFor(f, key),
        required: false,
        choices: new Set<string>(),
        banks: [],
      };
      if (!item.banks.includes(bank)) item.banks.push(bank);
      item.required ||= f.required;
      for (const choice of f.options ?? []) item.choices.add(canonicalOption(f, choice));
      controls.set(key, item);
    }
    for (const d of schema?.documents ?? [])
      if (d.available) documents.set(d.id, d.metadata?.name ?? d.path.at(-1) ?? "Documento");
    const values = Object.fromEntries(
      fields.map((f) => [f.key, fieldPayload(f.type, bankValue(f, common))]).filter(([, v]) => v),
    );
    const attachments = selectedDocs.filter((id) =>
      schema?.documents.some((d) => d.available && d.id === id),
    );
    const signature = JSON.stringify([
      op?.preparation_id,
      product,
      values,
      attachments,
      analyze,
      client,
    ]);
    const checked = checks[bank]?.signature === signature ? checks[bank] : undefined;
    const progressData = progress[index]?.data;
    return {
      bank,
      product,
      op,
      fields,
      values,
      attachments,
      signature,
      checked,
      schema,
      progressData,
      error: forms[index].error ?? context.error ?? progress[index]?.error,
    };
  });
  type Row = (typeof rows)[number];
  async function act(row: Row, action: "review" | "preview" | "cashmeDraft") {
    const { bank, product, values, attachments, signature, checked } = row;
    const call = <T,>(data: object) => bankCall<T>({ lead, institution: bank, ...data });
    if (action === "preview" || action === "cashmeDraft") {
      if (!checked || Object.keys(checked.review.pending).length) return;
      const submitted = await call<NonNullable<Progress["preview"]>>({
        action,
        values,
        attachments,
        eligibility: checked.analysis,
        revision: checked.review.revision,
        ...(action === "cashmeDraft" ? { saveDraft: true } : {}),
      });
      if (submitted?.job_id) {
        qc.setQueryData<Progress>(["bank-progress", lead, bank], (previous) => ({
          prepared: previous?.prepared ?? null,
          draft: action === "cashmeDraft" ? submitted : (previous?.draft ?? null),
          preview: action === "preview" ? submitted : (previous?.preview ?? null),
        }));
      }
    } else {
      const prepared = await call<BankOperation & { preparation?: Progress["prepared"] }>({
        action: "prepare",
        product,
        attachments,
        analyzeDocuments: analyze,
      });
      const getProgress = () =>
        qc.fetchQuery({
          queryKey: ["bank-progress", lead, bank],
          staleTime: 0,
          queryFn: ({ signal }) =>
            bankCall<Progress>({ lead, institution: bank, action: "progress" }, signal),
        });
      let current =
        prepared.preparation?.status === "completed"
          ? { prepared: prepared.preparation }
          : await getProgress();
      for (
        let i = 0;
        i < 45 && current.prepared && ["running", "queued"].includes(current.prepared.status);
        i++
      ) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        current = await getProgress();
      }
      if (
        current.prepared?.job_id !== prepared.preparation_id ||
        current.prepared?.status !== "completed"
      )
        throw new Error(
          "Preparação pendente ou interrompida. Confira o progresso e tente revisar novamente.",
        );
      const ltv =
        product === "AUTO_EQUITY"
          ? null
          : await call<{ analysis_id: string; results: Record<Bank, Record<string, unknown>> }>({
              action: "ltv",
              values: {
                ...Object.fromEntries(
                  row.fields.map((f) => [
                    sharedKey(f, common),
                    fieldPayload(f.type, bankValue(f, common)),
                  ]),
                ),
                ...values,
              },
              attachments,
            });
      const validation = await call<z.infer<typeof review>>({
        action: "validate",
        eligibility: ltv?.analysis_id,
        values,
        attachments,
      });
      const updated = JSON.parse(signature);
      updated[0] = prepared.preparation_id;
      setChecks((old) => ({
        ...old,
        [bank]: {
          signature: JSON.stringify(updated),
          review: validation,
          analysis: ltv?.analysis_id,
          ltv: ltv?.results[bank] ?? null,
        },
      }));
    }
  }
  async function execute(chosen: Row[], action: "review" | "preview" | "cashmeDraft") {
    if (lock.current) return;
    lock.current = true;
    if (action === "review") performance.clearMarks("bank-review:commit");
    const started = performance.now();
    setBusy(true);
    try {
      setSaveError("");
      if (action === "review") {
        const saved = await bankCall<{ revision: number }>({
          lead,
          action: "saveReview",
          product: official,
          revision,
          edits: Object.fromEntries(
            Object.entries(edits).map(([key, value]) => {
              const field = controls.get(key);
              return [key, field && value ? fieldPayload(field.type, value) : value];
            }),
          ),
          documents: selectedDocs,
        });
        setRevision(saved.revision);
      }
      await Promise.all(
        chosen
          .filter((row) => action !== "review" || !row.checked)
          .map(async (row) => {
            setMessages((old) => ({
              ...old,
              [row.bank]: "",
            }));
            try {
              await act(row, action);
            } catch (e) {
              setMessages((old) => ({
                ...old,
                [row.bank]: e instanceof Error ? e.message : "Operação indisponível.",
              }));
            }
          }),
      );
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["bank-lead", lead] }),
        qc.invalidateQueries({ queryKey: ["bank-progress", lead] }),
      ]);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Falha ao salvar revisão.");
    } finally {
      performance.measure("bank-integration:" + action, { start: started, end: performance.now() });
      lock.current = false;
      setBusy(false);
    }
  }
  async function submit(row: Row) {
    if (
      lock.current ||
      !row.checked ||
      row.progressData?.submission?.job ||
      !row.progressData?.submission?.available ||
      Object.keys(row.checked.review.pending).length
    )
      return;
    const source = row.bank === "cashme" ? row.progressData.draft : row.progressData.preview;
    if (!source || source.status !== "completed") return;
    lock.current = true;
    setBusy(true);
    setMessages((previous) => ({ ...previous, [row.bank]: "" }));
    try {
      const submitted = await bankCall<NonNullable<Progress["preview"]>>({
        lead,
        institution: row.bank,
        action: "submitProposal",
        revision: row.checked.review.revision,
        source: source.job_id,
        confirmed: true,
        borrowerAuthorized: true,
      });
      qc.setQueryData<Progress>(["bank-progress", lead, row.bank], (previous) => ({
        prepared: previous?.prepared ?? null,
        draft: previous?.draft ?? null,
        preview: previous?.preview ?? null,
        submission: { available: true, job: submitted },
      }));
    } catch (error) {
      setMessages((previous) => ({
        ...previous,
        [row.bank]:
          error instanceof Error
            ? error.message
            : "Não foi possível verificar a solicitação de envio.",
      }));
    } finally {
      await qc.invalidateQueries({ queryKey: ["bank-progress", lead, row.bank] });
      await qc.invalidateQueries({ queryKey: ["bank-lead", lead] });
      setBusy(false);
      lock.current = false;
    }
  }

  if (!rows.length) return null;
  const ready = rows.filter(
    (row) =>
      !row.progressData?.submission?.job &&
      !row.error &&
      row.checked &&
      !Object.keys(row.checked.review.pending).length &&
      row.schema?.preview_available &&
      !["queued", "running"].includes(row.progressData?.preview?.status ?? "") &&
      (row.bank === "galleria" ||
        row.progressData?.preview?.status !== "completed" ||
        row.progressData.preview.result?.revision !== row.checked.review.revision),
  );
  const groupNames = [...new Set([...controls.values()].map((control) => control.group))];
  const grouped = groupNames.map(
    (group) => [group, [...controls].filter(([, control]) => control.group === group)] as const,
  );
  const fieldsPending = [...controls].filter(
    ([key, field]) =>
      (field.required && !common[key]) || fieldIssue(field.type, common[key] ?? "") !== null,
  );
  const hasSchema = rows.every((row) => row.schema);
  if (step === 0) return null;
  return (
    <section className="space-y-4 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
      {saveError && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive"
        >
          {saveError}
        </p>
      )}
      {rows
        .filter((row) => !row.schema)
        .map((row) =>
          row.error ? (
            <div key={row.bank} role="alert" className="rounded-lg border p-3 text-sm">
              {banks[row.bank]} · {row.error.message}{" "}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void qc.invalidateQueries({ queryKey: ["bank-form", lead] })}
              >
                Tentar novamente
              </Button>
            </div>
          ) : (
            <Skeleton
              key={row.bank}
              className="h-12"
              aria-label={"Carregando " + banks[row.bank]}
            />
          ),
        )}
      {step === 1 && (
        <fieldset disabled={busy} className="space-y-2">
          <legend className="mb-2 flex items-center gap-2 text-sm font-medium">
            {fieldsPending.length ? (
              <AlertCircle className="size-4 text-amber-700" />
            ) : (
              <Check className="size-4 text-emerald-700" />
            )}
            {fieldsPending.length
              ? fieldsPending.length + " campos para conferir"
              : "Campos obrigatórios preenchidos"}
          </legend>
          {numberConflict && (
            <p className="py-1 text-sm text-destructive" role="alert">
              O imóvel tem um número no cadastro. Confirme a situação do endereço na seção Garantia.
            </p>
          )}
          {[...grouped].map(([group, fields]) => {
            const pending = fieldsPending.filter(([, item]) => item.group === group).length;
            return (
              <details
                key={group}
                className="group rounded-xl border bg-card"
                open={openGroups[group] ?? pending > 0}
                onToggle={(event) => {
                  const open = event.currentTarget.open;
                  setOpenGroups((previous) =>
                    previous[group] === open ? previous : { ...previous, [group]: open },
                  );
                }}
              >
                <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl p-4 transition-colors hover:bg-muted motion-reduce:transition-none [&::-webkit-details-marker]:hidden">
                  <span className="flex-1 font-medium">{group}</span>
                  <span className="text-xs text-muted-foreground">
                    {pending
                      ? pending + (pending === 1 ? " pendente" : " pendentes")
                      : fields.length + (fields.length === 1 ? " campo" : " campos")}
                  </span>
                  <ChevronDown
                    className="size-4 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                </summary>
                <div className="grid gap-4 border-t p-4 sm:grid-cols-2">
                  {group === "Titularidade do imóvel — CashMe" &&
                    common.cashme_ownership_structure &&
                    common.cashme_ownership_structure !== "Único proprietário PF" && (
                      <p
                        className="col-span-full rounded-lg border border-amber-600/30 p-3 text-sm text-amber-800"
                        role="alert"
                      >
                        Esta estrutura de titularidade exige revisão administrativa.
                      </p>
                    )}
                  {group === "Vendedor e proprietário do imóvel — CashMe" &&
                    common.cashme_client_is_owner === "Não" && (
                      <div className="col-span-full rounded-lg bg-muted/40 p-3 text-sm">
                        <Badge variant="outline">Vendedor</Badge>
                        <p className="mt-2">
                          O vendedor será o proprietário associado ao imóvel. Sua renda fica
                          excluída da operação.
                        </p>
                      </div>
                    )}
                  {group === "Dados do cônjuge do vendedor" && (
                    <div className="col-span-full rounded-lg bg-muted/40 p-3 text-sm">
                      <Badge variant="outline">Anuente</Badge>
                      <p className="mt-2">Vinculado ao vendedor, sem composição de renda.</p>
                    </div>
                  )}
                  {fields.map(([key, field]) => {
                    const errors = rows.flatMap((row) =>
                      row.fields
                        .filter(
                          (item) =>
                            sharedKey(item, common) === key &&
                            row.checked?.review.pending[item.key],
                        )
                        .map(
                          (item) => banks[row.bank] + " · " + row.checked!.review.pending[item.key],
                        ),
                    );
                    const cashme = rows.find((row) => row.bank === "cashme");
                    const matchedCandidates = sellerDocumentValues(
                      key,
                      common,
                      cashme?.progressData?.prepared?.result?.profile as Parameters<
                        typeof sellerDocumentValues
                      >[2],
                    );
                    const localIssue = fieldIssue(field.type, common[key] ?? "");
                    if (localIssue) errors.unshift(localIssue);
                    return (
                      <label key={key} className="min-w-0 space-y-1 text-sm">
                        <span className="block font-medium">
                          {field.label}
                          {field.required ? " *" : ""}
                        </span>
                        {field.banks.length === 1 && rows.length > 1 && (
                          <small className="block text-muted-foreground">
                            {banks[field.banks[0]]}
                          </small>
                        )}
                        {isCashmeDocument(key) ? (
                          <select
                            className={inputClass}
                            value={common[key] ?? ""}
                            aria-invalid={errors.length > 0}
                            onChange={(event) => {
                              const value = event.target.value;
                              setEdits((old) => ({ ...old, [key]: value }));
                              if (value) setDocs((old) => [...new Set([...old, value])]);
                            }}
                          >
                            <option value="">Sem arquivo confirmado</option>
                            {[...documents].map(([id, name]) => (
                              <option key={id} value={id}>
                                {name}
                              </option>
                            ))}
                          </select>
                        ) : field.choices.size ? (
                          <select
                            className={inputClass + " min-h-9"}
                            value={common[key] ?? ""}
                            aria-invalid={errors.length > 0}
                            onChange={(event) => {
                              const value = event.target.value;
                              setEdits((previous) => ({
                                ...previous,
                                [key]: value,
                                ...(key === "no_number" && value === "Sim"
                                  ? { property_number: "" }
                                  : {}),
                              }));
                            }}
                          >
                            <option value="">Selecione</option>
                            {[...field.choices].map((choice) => (
                              <option key={choice}>{choice}</option>
                            ))}
                          </select>
                        ) : (
                          <BankField
                            kind={field.type}
                            value={common[key] ?? ""}
                            invalid={errors.length > 0}
                            readOnly={key === "galleria_responsible"}
                            onValue={(value) =>
                              setEdits((previous) => ({ ...previous, [key]: value }))
                            }
                          />
                        )}
                        {matchedCandidates.map((value) => (
                          <Button
                            key={value}
                            type="button"
                            variant="outline"
                            size="sm"
                            className="mt-1 h-auto max-w-full whitespace-normal text-left"
                            onClick={() => setEdits((previous) => ({ ...previous, [key]: value }))}
                          >
                            Confirmar dado do documento · {fieldText(field.type, value)}
                          </Button>
                        ))}
                        {errors.map((error) => (
                          <small className="block text-destructive" key={error}>
                            {error}
                          </small>
                        ))}
                      </label>
                    );
                  })}
                </div>
              </details>
            );
          })}
        </fieldset>
      )}
      {step === 2 && (
        <fieldset disabled={busy} className="space-y-3 rounded-xl border bg-card p-4">
          <legend className="sr-only">Arquivos do Nextcloud</legend>
          <h4 className="flex items-center gap-2 font-medium">
            <Cloud className="size-4" aria-hidden="true" /> Inventário do Nextcloud
          </h4>
          <p className="text-sm text-muted-foreground">
            {!client
              ? "Vincule a pasta na ficha para consultar os arquivos."
              : !hasSchema
                ? "Consultando o inventário…"
                : documents.size + " arquivos disponíveis no inventário"}
          </p>
          {context.data?.folder && (
            <p className="text-sm text-muted-foreground">
              {context.data.folder.status === "confirmed"
                ? (context.data.folder.path.at(-1) ?? "Pasta confirmada")
                : "Pasta aguardando confirmação no Nextcloud"}
            </p>
          )}
          {[...documents].map(([id, name]) => (
            <label key={id} className="flex items-start gap-2 break-all text-sm">
              <input
                type="checkbox"
                className="mt-0.5 accent-gold"
                checked={selectedDocs.includes(id)}
                onChange={(event) =>
                  setDocs(
                    event.target.checked
                      ? [...selectedDocs, id]
                      : selectedDocs.filter((value) => value !== id),
                  )
                }
              />
              {name}
            </label>
          ))}
          {documents.size > 0 && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-gold"
                checked={analyze}
                onChange={(event) => setAnalyze(event.target.checked)}
              />
              Analisar documentos selecionados
            </label>
          )}
          {rows.map(
            (row) =>
              row.schema && (
                <DocumentChecklist key={row.bank} bank={row.bank} schema={row.schema} />
              ),
          )}
        </fieldset>
      )}
      {step === 3 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
          <Button
            disabled={
              !client ||
              busy ||
              !hasSchema ||
              fieldsPending.some(([key, field]) => fieldIssue(field.type, common[key] ?? ""))
            }
            onClick={() => void execute(rows, "review")}
          >
            {busy && (
              <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            )}
            {busy ? "Consultando instituições…" : "Revisar instituições"}
          </Button>
          {fieldsPending.length > 0 && (
            <Button type="button" variant="outline" onClick={onEdit}>
              Corrigir dados
            </Button>
          )}
          <p className="text-sm text-muted-foreground" role="status">
            {!client
              ? "Vincule a pasta na ficha do lead."
              : busy
                ? "Preparação e validação bancária em andamento."
                : "A revisão confirma dados e limites de cada instituição."}
          </p>
        </div>
      )}
      {step === 3 && (
        <div className="grid items-start gap-3 lg:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => (
            <article key={r.bank} className="space-y-3 rounded-xl border bg-card p-4">
              <div className="flex items-center justify-between gap-2 border-b pb-3">
                <h3 className="font-semibold">{banks[r.bank]}</h3>
                <span className="rounded-full border px-2.5 py-1 text-xs font-medium">
                  {ready.includes(r)
                    ? "Pronto para prévia"
                    : r.checked
                      ? "Revisão disponível"
                      : "Revisão pendente"}
                </span>
              </div>
              {(r.error || messages[r.bank]) && (
                <p role="alert">{messages[r.bank] || r.error?.message}</p>
              )}
              <p role="status">
                {busy && !r.checked
                  ? "Processando revisão"
                  : r.error || messages[r.bank]
                    ? "Confira a mensagem da instituição."
                    : r.checked && Object.keys(r.checked.review.pending).length
                      ? "Corrija os itens indicados abaixo."
                      : r.schema?.preview_available === false
                        ? r.checked
                          ? "Dados revisados. Disponível somente para revisão."
                          : "Disponível somente para revisão."
                        : r.checked
                          ? "Revisão concluída."
                          : "Aguardando revisão dos dados."}
              </p>
              {r.schema?.preview_available === false && (
                <p>
                  {r.schema.portal_limit} O CRM não cria rascunho bancário para esta modalidade.
                </p>
              )}
              {!r.checked && r.fields.some((f) => f.required && !r.values[f.key]) && (
                <details className="rounded-lg border p-3 text-sm">
                  <summary className="cursor-pointer font-medium">
                    Campos obrigatórios pendentes
                  </summary>
                  <ul className="mt-2 space-y-1 text-muted-foreground">
                    {r.fields
                      .filter((f) => f.required && !r.values[f.key])
                      .map((f) => (
                        <li key={f.key}>{f.label}</li>
                      ))}
                  </ul>
                </details>
              )}
              {r.checked?.ltv && (
                <LtvResult result={r.checked.ltv} requested={common.credit_amount} />
              )}
              {!!r.checked?.ltv?.ltv_blocker && r.checked.analysis && (
                <Decision
                  key={r.checked.analysis}
                  documents={documents}
                  allowRevalue={r.product === "HOME_EQUITY"}
                  onConfirm={async (decision) => {
                    const input = { lead, institution: r.bank };
                    const response = await bankCall<{
                      history: { platform: Bank; adjusted: Record<string, unknown> }[];
                    }>({
                      ...input,
                      ...decision,
                      analysis: r.checked!.analysis,
                      action: "decision",
                      authorized: true,
                    });
                    const updated = await bankCall<z.infer<typeof review>>({
                      ...input,
                      values: r.values,
                      attachments: r.attachments,
                      action: "validate",
                      eligibility: r.checked!.analysis,
                    });
                    setChecks((old) => ({
                      ...old,
                      [r.bank]: {
                        ...r.checked!,
                        review: updated,
                        ltv:
                          response.history.find((h) => h.platform === r.bank)?.adjusted ??
                          r.checked!.ltv,
                      },
                    }));
                  }}
                />
              )}
              {r.product === "AUTO_EQUITY" && <p>Regra de LTV do veículo não verificada.</p>}
              {r.schema && <DocumentChecklist bank={r.bank} schema={r.schema} />}
              {r.checked &&
                Object.entries(r.checked.review.pending).map(([key, value]) => (
                  <p className="text-destructive" key={key}>
                    {r.fields.find((f) => f.key === key)?.label ?? key} ·{" "}
                    {value.replaceAll("_", " ")}
                  </p>
                ))}
              {r.bank === "cashme" && r.product === "REAL_ESTATE_FINANCING" && (
                <CashmeParticipants
                  values={r.checked?.review.values ?? r.values}
                  model={r.checked?.review.participant_model}
                />
              )}
              <details>
                <summary>Conferir dados da instituição</summary>
                <dl>
                  {r.fields.map((f: Field) => (
                    <div key={f.key}>
                      <dt className="inline font-medium">{f.label} </dt>
                      <dd className="inline">
                        {r.checked?.review.values[f.key] ?? r.values[f.key] ?? "Pendente"}
                      </dd>
                    </div>
                  ))}
                </dl>
              </details>
              {r.schema?.preview_available && (
                <p className="text-sm">
                  {r.bank === "galleria"
                    ? "Abrir o cadastro reserva um número de contrato. A prévia bloqueia o envio da proposta."
                    : r.schema.portal_limit}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
      {step === 4 && (
        <div className="space-y-3">
          <Button
            type="button"
            disabled={busy || !ready.length}
            onClick={() => void execute(ready, "preview")}
          >
            {busy ? (
              <Loader2 className="animate-spin motion-reduce:animate-none" />
            ) : (
              <Play aria-hidden="true" />
            )}
            Executar prévias ({ready.length})
          </Button>
          <div className="grid items-start gap-3 lg:grid-cols-2 xl:grid-cols-3">
            {rows.map((r) => {
              const preview = r.progressData?.preview;
              const submission = r.progressData?.submission;
              const source = r.bank === "cashme" ? r.progressData?.draft : preview;
              const sourceResult = source?.result;
              const finalVerified =
                r.bank === "cashme"
                  ? sourceResult?.product === "ACQUISITION_SFI" &&
                    typeof sourceResult.draft_id === "string"
                  : r.bank === "galleria"
                    ? sourceResult?.preview_mode === "official_portal" &&
                      Array.isArray(sourceResult.portal_steps) &&
                      sourceResult.portal_steps.includes("Revisão final")
                    : Array.isArray(sourceResult?.portal_steps) &&
                      sourceResult.portal_steps.includes(
                        r.product === "AUTO_EQUITY"
                          ? "/auto/lead/step-3"
                          : "/home-financing/lead/step-final",
                      );
              const canSubmit =
                !busy &&
                !r.error &&
                !!submission?.available &&
                (r.bank !== "cashme" ||
                  (r.values.cashme_client_is_owner === "Sim" &&
                    sourceResult?.reviewed_property_owner === "buyer")) &&
                !submission.job &&
                !!r.checked &&
                !Object.keys(r.checked.review.pending).length &&
                source?.status === "completed" &&
                finalVerified &&
                (r.bank === "cashme" || source.result?.revision === r.checked.review.revision);
              return (
                <article key={r.bank} className="space-y-3 rounded-xl border bg-card p-4">
                  <h3 className="font-semibold">{banks[r.bank]}</h3>
                  {(messages[r.bank] || r.error) && (
                    <p role="alert" className="text-sm text-destructive">
                      {messages[r.bank] ?? r.error?.message}
                    </p>
                  )}
                  <ExecutionStatus preview={preview} fields={r.fields} />
                  {r.bank === "cashme" &&
                    preview?.status === "completed" &&
                    preview.result?.preview_scope === "simulation" && (
                      <p className="text-sm text-muted-foreground">
                        Simulador conferido. A titularidade do imóvel ainda depende da conferência
                        no rascunho.
                      </p>
                    )}
                  {preview && ["queued", "running"].includes(preview.status) && (
                    <LiveView
                      lead={lead}
                      bank={r.bank}
                      id={preview.job_id}
                      fields={r.fields}
                      phase={preview.progress?.browser_phase}
                      queued={preview.status === "queued"}
                      open={activeView === preview.job_id}
                      onToggle={() =>
                        setActiveView(activeView === preview.job_id ? null : preview.job_id)
                      }
                    />
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy || !ready.includes(r)}
                      onClick={() => void execute([r], "preview")}
                    >
                      {r.bank === "galleria" && preview
                        ? "Reexecutar prévia"
                        : preview?.status === "failed"
                          ? "Tentar novamente"
                          : "Executar prévia"}
                    </Button>
                    <BankSubmissionDialog
                      bank={banks[r.bank]}
                      customer={r.checked?.review.values.name ?? r.values.name ?? common.name}
                      product={r.product.replaceAll("_", " ")}
                      disabled={!canSubmit}
                      onConfirm={() => void submit(r)}
                    />
                  </div>
                  {r.bank === "galleria" &&
                    preview &&
                    !r.checked &&
                    !submission?.job &&
                    ["completed", "failed"].includes(preview.status) && (
                      <Button
                        variant="outline"
                        disabled={busy || !client}
                        onClick={() => void execute([r], "review")}
                      >
                        Revisar dados para reexecutar no Galleria
                      </Button>
                    )}
                  {!submission?.job && !canSubmit && (
                    <p className="text-xs text-muted-foreground">
                      {r.bank === "cashme" &&
                      r.product === "REAL_ESTATE_FINANCING" &&
                      r.values.cashme_client_is_owner !== "Sim"
                        ? "Envio final bloqueado para aquisição com vendedor ou titularidade pendente."
                        : submission?.available
                          ? r.bank === "cashme"
                            ? "Conclua o rascunho vinculado à revisão."
                            : "Conclua a prévia da revisão vigente."
                          : "Envio final indisponível para esta modalidade."}
                    </p>
                  )}
                  {submission?.job && (
                    <div className="space-y-2 rounded-lg border p-3" role="status">
                      <p className="font-medium">
                        Envio real ·{" "}
                        {submission.job.status === "completed" &&
                        submission.job.result?.submission_state === "confirmed"
                          ? "Confirmado pelo portal"
                          : submission.job.status === "failed"
                            ? "Conferência manual necessária"
                            : progressLabels[submission.job.status]}
                      </p>
                      {submission.job.error && (
                        <p className="text-sm text-destructive">{submission.job.error}</p>
                      )}
                      {typeof submission.job.result?.proposal_id === "string" && (
                        <p className="text-sm">Proposta {submission.job.result.proposal_id}</p>
                      )}
                      {typeof submission.job.result?.contract_number === "string" && (
                        <p className="text-sm">Contrato {submission.job.result.contract_number}</p>
                      )}
                      {["queued", "running"].includes(submission.job.status) && (
                        <LiveView
                          lead={lead}
                          bank={r.bank}
                          id={submission.job.job_id}
                          fields={r.fields}
                          phase={submission.job.progress?.browser_phase}
                          queued={submission.job.status === "queued"}
                          open={activeView === submission.job.job_id}
                          onToggle={() =>
                            setActiveView(
                              activeView === submission.job?.job_id
                                ? null
                                : (submission.job?.job_id ?? null),
                            )
                          }
                        />
                      )}
                    </div>
                  )}
                  {r.bank === "cashme" && r.schema?.sfi_draft_available && !r.op?.proposal_id && (
                    <div className="space-y-2">
                      <Button
                        variant="outline"
                        disabled={
                          busy ||
                          !r.checked ||
                          !!Object.keys(r.checked.review.pending).length ||
                          !!r.progressData?.draft ||
                          (r.values.cashme_client_is_owner === "Não" &&
                            !r.schema.sfi_participant_draft_available)
                        }
                        onClick={() => {
                          if (
                            window.confirm(
                              "Calcular a simulação e criar um rascunho de Aquisição SFI na CashMe com os dados e PDFs selecionados na revisão? O envio para análise permanece bloqueado.",
                            )
                          )
                            void execute([r], "cashmeDraft");
                        }}
                      >
                        Criar rascunho na CashMe
                      </Button>
                      {r.values.cashme_client_is_owner === "Não" &&
                      !r.schema.sfi_participant_draft_available ? (
                        <p role="status" className="text-sm text-amber-700">
                          Gravação de vendedor, anuente e proprietário aguardando homologação no
                          portal CashMe.
                        </p>
                      ) : (
                        <p>
                          O rascunho pode receber RG e comprovante de residência do comprador em
                          PDF.
                        </p>
                      )}
                      {r.values.cashme_client_is_owner === "Não" && (
                        <p className="text-sm">
                          A prévia do simulador não confirma a titularidade. Confira o resultado da
                          gravação do rascunho.
                        </p>
                      )}
                      {r.progressData?.draft && (
                        <>
                          <p role="status">
                            Rascunho CashMe · {progressLabels[r.progressData.draft.status]}
                          </p>
                          {r.progressData.draft.status === "completed" &&
                            Array.isArray(r.progressData.draft.result?.attached_roles) && (
                              <p>
                                Anexos confirmados na CashMe:{" "}
                                {r.progressData.draft.result.attached_roles.length}.
                              </p>
                            )}
                          {r.progressData.draft.result?.property_owner_verified === true && (
                            <div className="rounded-lg border p-3 text-sm" role="status">
                              <Check className="mr-1 inline size-4 text-emerald-700" /> Vendedor
                              confirmado como proprietário no portal. Papéis e composição de renda
                              conferidos.
                            </div>
                          )}
                          {r.progressData.draft.error && (
                            <p role="alert">{r.progressData.draft.error}</p>
                          )}
                          {typeof r.progressData.draft.result?.draft_id === "string" && (
                            <p>Identificador CashMe · {r.progressData.draft.result.draft_id}</p>
                          )}
                          {["queued", "running"].includes(r.progressData.draft.status) && (
                            <LiveView
                              key={r.progressData.draft.job_id}
                              fields={r.fields}
                              lead={lead}
                              bank={r.bank}
                              id={r.progressData.draft.job_id}
                              open={activeView === r.progressData.draft.job_id}
                              onToggle={() =>
                                setActiveView(
                                  activeView === r.progressData?.draft?.job_id
                                    ? null
                                    : (r.progressData?.draft?.job_id ?? null),
                                )
                              }
                              queued={r.progressData.draft.status === "queued"}
                              phase={r.progressData.draft.progress?.browser_phase}
                            />
                          )}
                        </>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

function isCashmeDocument(key: string) {
  return key.startsWith("cashme_") && key.endsWith("_doc");
}

function CashmeParticipants({
  values,
  model,
}: {
  values: Values;
  model?: z.infer<typeof review>["participant_model"];
}) {
  const third = values.cashme_client_is_owner === "Não";
  const consent = values.cashme_seller_consent_required === "Sim";
  const confirmedOwner =
    values.cashme_owner_confirmed === "Sim" &&
    values.cashme_ownership_structure === "Único proprietário PF";
  const owner =
    confirmedOwner &&
    (!model || model.property_owner_id) &&
    (third
      ? values.cashme_seller_name
      : values.cashme_client_is_owner === "Sim"
        ? values.name
        : "");
  const expected = [
    { id: "buyer", name: values.name, role: "Comprador", composes_income: true },
    ...(["Casado", "União estável"].includes(values.marital_status)
      ? [
          {
            id: "buyer_spouse",
            name: values.spouse_name,
            role: "Cônjuge do comprador",
            composes_income: values.spouse_composes_income === "Sim",
          },
        ]
      : []),
    ...(third
      ? [
          {
            id: "seller",
            name: values.cashme_seller_name,
            role: "Vendedor",
            composes_income: false,
          },
        ]
      : []),
    ...(third && consent
      ? [
          {
            id: "seller_spouse",
            name: values.cashme_seller_spouse_name,
            role: "Anuente",
            composes_income: false,
          },
        ]
      : []),
  ];
  const people = expected.map(
    (person) => model?.participants.find((confirmed) => confirmed.id === person.id) ?? person,
  );
  return (
    <div className="space-y-2 rounded-lg border p-3 text-sm">
      <h4 className="font-medium">Participantes e titularidade</h4>
      {people.map((person) => (
        <div key={person.id} className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{person.role}</Badge>
          <span>{person.name || "Pendente"}</span>
          <small className="text-muted-foreground">
            {person.composes_income ? "Compõe renda" : "Sem composição de renda"}
          </small>
        </div>
      ))}
      <p>
        <strong>Proprietário do imóvel</strong> {owner || "Pendente de confirmação"}
      </p>
      {third && consent && <p>O anuente está vinculado ao vendedor.</p>}
      {model?.unassigned_documents?.length ? (
        <p className="text-muted-foreground">
          {model.unassigned_documents.length} arquivo(s) sem destino indicado na CashMe. Permanecem
          na pasta Nextcloud.
        </p>
      ) : null}
    </div>
  );
}

function groupFor(field: Field, key: string) {
  if (key.startsWith("cashme_seller_spouse_")) return "Dados do cônjuge do vendedor";
  if (key.startsWith("cashme_seller_") || key === "cashme_ownership_doc")
    return "Vendedor e proprietário do imóvel — CashMe";
  if (key.startsWith("cashme_buyer_")) return "Documentos do comprador — CashMe";
  if (
    ["cashme_client_is_owner", "cashme_ownership_structure", "cashme_owner_confirmed"].includes(key)
  )
    return "Titularidade do imóvel — CashMe";
  if (key === "marital_status" || key === "marriage_regime" || key.startsWith("spouse_"))
    return "Estado civil e cônjuge";
  if (key.startsWith("residential_") || ["email", "phone"].includes(key))
    return "Contato e endereço residencial";
  if (
    ["profession", "occupation", "monthly_income", "second_income", "second_profession"].includes(
      key,
    )
  )
    return "Situação profissional e renda";
  if (["name", "cpf", "cnpj", "birth_date", "person_type"].includes(key)) return "Dados pessoais";
  if (["credit_amount", "property_purchase_price", "down_payment", "term", "fgts"].includes(key))
    return "Dados da operação";
  if (
    key.startsWith("property_") ||
    ["city", "state", "no_number", "complement", "plate"].includes(key)
  )
    return "Garantia";
  const group = field.form?.group;
  if (group === "collateral") return "Garantia";
  if (group === "income") return "Situação profissional e renda";
  if (group === "address") return "Contato e endereço residencial";
  return "Complementos por instituição";
}

function BankField({
  kind,
  value,
  readOnly,
  invalid,
  onValue,
}: {
  kind: string;
  value: string;
  readOnly: boolean;
  invalid: boolean;
  onValue: (value: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const decimal = ["area", "money", "money_integer", "percent"].includes(kind);
  const digitMask = ["cpf", "cnpj", "zip", "phone", "telephone", "date", "adult_date"].includes(
    kind,
  );
  function restoreCaret(input: HTMLInputElement, digits: number) {
    requestAnimationFrame(() => {
      if (document.activeElement !== input) return;
      let index = 0;
      for (let count = 0; index < input.value.length && count < digits; index++)
        if (/\d/.test(input.value[index])) count++;
      input.setSelectionRange(index, index);
    });
  }
  return (
    <span className="relative block">
      <Input
        value={decimal || digitMask ? fieldText(kind, value, editing) : value}
        readOnly={readOnly}
        aria-invalid={invalid}
        className={kind === "area" || kind === "percent" ? "pr-12" : undefined}
        inputMode={decimal ? "decimal" : digitMask || kind === "integer" ? "numeric" : undefined}
        onFocus={(event) => {
          if (decimal)
            restoreCaret(
              event.currentTarget,
              event.currentTarget.value
                .slice(0, event.currentTarget.selectionStart ?? 0)
                .replace(/\D/g, "").length,
            );
          setEditing(true);
        }}
        onBlur={() => setEditing(false)}
        onKeyDown={(event) => {
          if (!digitMask || readOnly || event.key !== "Backspace") return;
          const input = event.currentTarget;
          const at = input.selectionStart ?? 0;
          if (at < 2 || at !== input.selectionEnd || /\d/.test(input.value[at - 1])) return;
          const digits = input.value.slice(0, at).replace(/\D/g, "");
          if (!digits.length) return;
          event.preventDefault();
          const tail = input.value.slice(at).replace(/\D/g, "");
          onValue(fieldText(kind, digits.slice(0, -1) + tail, true));
          restoreCaret(input, digits.length - 1);
        }}
        onChange={(event) => {
          const input = event.currentTarget;
          const next =
            digitMask || decimal || kind === "integer"
              ? inputDraft(kind, input.value)
              : input.value;
          if (next === null) return;
          if (digitMask && next !== input.value)
            restoreCaret(
              input,
              input.value.slice(0, input.selectionStart ?? 0).replace(/\D/g, "").length,
            );
          onValue(next);
        }}
      />
      {kind === "area" || kind === "percent" ? (
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted-foreground">
          {kind === "area" ? "m²" : "%"}
        </span>
      ) : null}
    </span>
  );
}

function DocumentChecklist({ bank, schema }: { bank: Bank; schema: BankForm }) {
  const items = schema.checklist.items;
  const available = items.filter((item) => item.state === "available").length;
  const pending = items.filter((item) => item.state === "not_found").length;
  return (
    <details className="rounded-lg border px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">
        {banks[bank]} · {available} disponíveis · {pending} pendentes ·{" "}
        {items.length - available - pending} a conferir
      </summary>
      <ul className="mt-2 space-y-1 text-muted-foreground">
        {items.map((item) => (
          <li key={item.id}>
            {item.rule.document_type} ·{" "}
            {item.state === "available"
              ? "Disponível"
              : item.state === "not_found"
                ? "Pendente"
                : "A conferir"}
          </li>
        ))}
        {!items.length && <li>Lista de documentos indisponível.</li>}
      </ul>
    </details>
  );
}

const phaseLabels: Record<string, string> = {
  starting: "Inicializando navegador",
  opening_portal: "Acessando portal",
  authenticating: "Autenticando",
  checking_portfolio: "Conferindo carteira",
  waiting_document: "Aguardando consulta do documento",
  checking_fields: "Conferindo campos",
  UPLOADING_DOCUMENTS: "Anexando documentos revisados",
};

function ExecutionStatus({ preview, fields }: { preview?: Progress["preview"]; fields: Field[] }) {
  const result = preview?.result;
  const fieldErrors = Object.entries(result?.field_errors ?? {});
  const verified = Array.isArray(result?.verified_fields) ? result.verified_fields.length : null;
  const human = /verifica[çc][ãa]o humana|captcha|a[çc][ãa]o humana/i.test(preview?.error ?? "");
  const security = /seguran[çc]a|interrompida preventivamente/i.test(preview?.error ?? "");
  const running = preview?.status === "running";
  const live = running || preview?.status === "queued";
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [live]);
  const created = Date.parse(preview?.created_at ?? "");
  const updated = Date.parse(preview?.updated_at ?? "");
  const seconds = Math.max(0, Math.floor(((live ? now : updated) - created) / 1000));
  const duration = Number.isFinite(seconds)
    ? Math.floor(seconds / 60) + " min " + (seconds % 60) + " s"
    : null;
  const phase =
    typeof preview?.progress?.browser_phase === "string" ? preview.progress.browser_phase : "";
  const steps = Array.isArray(result?.portal_steps)
    ? result.portal_steps.filter((item): item is string => typeof item === "string")
    : [];
  const status = !preview
    ? "Não iniciada"
    : live
      ? progressLabels[preview.status]
      : human
        ? "Ação humana necessária"
        : security
          ? "Interrompida por segurança"
          : verified && (fieldErrors.length || preview.status === "failed")
            ? "Prévia parcial"
            : preview.status === "failed"
              ? "Erro técnico"
              : "Prévia concluída";
  const tone =
    status === "Prévia concluída"
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800"
      : live || !preview
        ? "bg-muted"
        : "border-amber-500/30 bg-amber-500/10 text-amber-900";
  return (
    <div className="space-y-3">
      <div role="status" className="flex flex-wrap items-center gap-2">
        <span
          className={
            "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium " +
            tone
          }
        >
          {running && (
            <Loader2
              className="size-3 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          )}
          {status}
        </span>
        {running && phase && (
          <span className="text-sm">
            {galleriaPhases[phase] ?? phaseLabels[phase] ?? "Navegando no portal"}
          </span>
        )}
      </div>
      {live && (
        <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div className="h-full w-full rounded-full bg-gold/70 motion-safe:animate-pulse" />
        </div>
      )}
      {(duration || Number.isFinite(updated)) && (
        <dl className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
          {duration && (
            <div>
              <dt>Tempo desde a fila</dt>
              <dd className="font-medium text-foreground">{duration}</dd>
            </div>
          )}
          {Number.isFinite(updated) && (
            <div>
              <dt>Último evento</dt>
              <dd className="font-medium text-foreground">
                {new Date(updated).toLocaleTimeString("pt-BR")}
              </dd>
            </div>
          )}
        </dl>
      )}
      {verified !== null && (
        <p className="text-sm">
          {verified} campos conferidos · {fieldErrors.length} pendências
        </p>
      )}
      {steps.length > 0 && (
        <ol className="flex flex-wrap gap-2" aria-label="Etapas registradas">
          {steps.map((stage, index) => (
            <li
              key={stage + index}
              className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs"
            >
              <Check className="size-3" aria-hidden="true" />
              {stage}
            </li>
          ))}
        </ol>
      )}
      {result?.preview_mode === "isolated_fixture" && (
        <p className="text-sm text-muted-foreground">Histórico de simulação local</p>
      )}
      {result?.preview_mode === "official_portal" && (
        <p className="text-sm text-muted-foreground">Portal oficial · submissão bloqueada</p>
      )}
      {(preview?.error || fieldErrors.length > 0) && (
        <details className="rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Diagnóstico da conferência</summary>
          {preview?.error && <p className="mt-2">{preview.error}</p>}
          <ul className="mt-2 space-y-1">
            {fieldErrors.map(([key, error]) => (
              <li key={key}>
                {fields.find((field) => field.key === key)?.label ?? key} · {String(error)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function LtvResult({ result, requested }: { result: Record<string, unknown>; requested?: string }) {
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
  const rule = result.rule;
  const limit = rule && typeof rule === "object" && "maximum_ltv" in rule ? rule.maximum_ltv : null;
  const percentage = (value: unknown) =>
    (100 * Number(value)).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "%";
  const metrics = Object.entries({
    LTV: ratio == null ? null : percentage(ratio),
    Limite: limit == null ? null : percentage(limit),
    "Crédito máximo":
      result.max_credit == null ? null : fieldText("money", String(result.max_credit)),
    "Crédito solicitado": requested ? fieldText("money", requested) : null,
    "Base de cálculo": result.base == null ? null : fieldText("money", String(result.base)),
    "Redução mínima":
      result.minimum_reduction == null
        ? null
        : fieldText("money", String(result.minimum_reduction)),
    "Avaliação mínima":
      result.minimum_valuation == null
        ? null
        : fieldText("money", String(result.minimum_valuation)),
    "Entrada mínima":
      result.minimum_entry == null ? null : fieldText("money", String(result.minimum_entry)),
  });
  return (
    <div className="space-y-2 rounded-lg bg-muted/50 p-3">
      <p className="text-xs font-medium">
        {labels[String(result.status)] ?? "Enquadramento a conferir"}
      </p>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
        {metrics.map(
          ([label, value]) =>
            value && (
              <div key={label} className="min-w-0">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="break-words font-semibold tabular-nums">{value}</dd>
              </div>
            ),
        )}
      </dl>
    </div>
  );
}

function Decision({
  documents,
  allowRevalue,
  onConfirm,
}: {
  documents: Map<string, string>;
  allowRevalue: boolean;
  onConfirm: (decision: object) => Promise<void>;
}) {
  const [choice, setChoice] = useState("keep"),
    [reason, setReason] = useState(""),
    [amount, setAmount] = useState(""),
    [doc, setDoc] = useState(""),
    [source, setSource] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const revalue = choice === "revalue";
  return (
    <fieldset disabled={busy} className="space-y-2 rounded border p-3">
      <legend>Ajuste aguardando confirmação</legend>
      <label>
        Condições para esta instituição
        <select className={inputClass} value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value="keep">Manter valores originais</option>
          <option value="reduce">Aplicar a redução calculada</option>
          {allowRevalue && <option value="revalue">Confirmar avaliação documentada</option>}
        </select>
      </label>
      <label>
        Justificativa
        <input
          className={inputClass}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      {revalue && (
        <>
          <label>
            Avaliação do laudo (R$)
            <input
              className={inputClass}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <label>
            Laudo no Nextcloud
            <select className={inputClass} value={doc} onChange={(e) => setDoc(e.target.value)}>
              <option value="">Selecione</option>
              {[...documents].map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Referência verificada no laudo
            <input
              className={inputClass}
              value={source}
              onChange={(e) => setSource(e.target.value)}
            />
          </label>
        </>
      )}
      <Button
        variant="outline"
        disabled={
          reason.trim().length < 8 || (revalue && (!doc || !amount || source.trim().length < 8))
        }
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await onConfirm({
              decision: choice,
              reason,
              ...(revalue
                ? {
                    appraisal: amount.replace(",", "."),
                    document_id: doc,
                    evidence_reference: source,
                    evidence_confirmed: true,
                  }
                : {}),
            });
          } catch (e) {
            setError(e instanceof Error ? e.message : "Falha na confirmação.");
          } finally {
            setBusy(false);
          }
        }}
      >
        Confirmar condições desta instituição
      </Button>
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
