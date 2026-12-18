import { useState } from "react";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { bankCall } from "@/lib/bank-integration/browser";
import { banks, type Bank, type BankOperation, type review } from "@/lib/bank-integration/contract";
import {
  bankValue,
  canonicalOption,
  sharedKey,
  visibleFields,
  type Field,
  type Values,
} from "@/lib/bank-integration/shared-form";
import { fmtBRL } from "@/lib/format";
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
}: {
  lead: string;
  bank: Bank;
  id: string;
  fields: Field[];
  phase?: unknown;
  queued: boolean;
}) {
  const [open, setOpen] = useState(true);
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
      <Button variant="outline" onClick={() => setOpen(!open)}>
        {open ? "Fechar visualização" : "Visualizar automação ao vivo"}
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
  const forms = useQueries({
    queries: destinations.map(({ bank, product }) => ({
      queryKey: ["bank-form", lead, bank, product, client],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        bankCall<BankForm>({ action: "form", lead, institution: bank, product }, signal),
    })),
  });
  const progress = useQueries({
    queries: destinations.map(({ bank }) => {
      const op = operations.find((x) => x.institution === bank);
      return {
        queryKey: ["bank-progress", lead, bank, op?.preparation_id, op?.preview_id],
        enabled: !!op?.preparation_id,
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          bankCall<Progress>({ action: "progress", lead, institution: bank }, signal),
        refetchInterval: (q: { state: { data?: Progress } }) =>
          !q.state.data ||
          [q.state.data.prepared, q.state.data.preview, q.state.data.draft].some(
            (j) => j && ["queued", "running"].includes(j.status),
          )
            ? 2000
            : (false as const),
      };
    }),
  });
  const defaults: Values = {};
  const candidates = new Map<string, Set<string>>();
  for (const [index, query] of forms.entries()) {
    const schema = query.data;
    if (!schema) continue;
    for (const field of schema.fields) {
      const key = sharedKey(field, { ...defaults, ...edits });
      const initial =
        schema.defaults[key] ??
        (field.form?.key === key && field.form?.key !== "property_purchase_price"
          ? schema.defaults[field.key]
          : undefined);
      if (initial) defaults[key] = canonicalOption(field, initial);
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
    if (!defaults[key] && set.size === 1) defaults[key] = [...set][0];
  const common: Values = {
    ...defaults,
    ...edits,
    galleria_responsible: "Ferreira Costa Capital LTDA",
  };
  const controls = new Map<
    string,
    { label: string; type: string; required: boolean; choices: Set<string>; banks: Bank[] }
  >();
  const documents = new Map<string, string>();
  const rows = destinations.map(({ bank, product }, index) => {
    const schema = forms[index].data;
    const op = operations.find((item) => item.institution === bank);
    const fields = visibleFields(schema?.fields ?? [], common);
    for (const f of fields) {
      const key = sharedKey(f, common);
      const item = controls.get(key) ?? {
        label: key === f.form?.variant?.key ? f.form.variant.label : (f.form?.label ?? f.label),
        type: f.type,
        required: false,
        choices: new Set<string>(),
        banks: [],
      };
      item.banks.push(bank);
      item.required ||= f.required;
      for (const choice of f.options ?? []) item.choices.add(canonicalOption(f, choice));
      controls.set(key, item);
    }
    for (const d of schema?.documents ?? [])
      if (d.available) documents.set(d.id, d.metadata?.name ?? d.path.at(-1) ?? "Documento");
    const values = Object.fromEntries(
      fields.map((f) => [f.key, bankValue(f, common)]).filter(([, v]) => v),
    );
    const attachments = selectedDocs.filter((id) =>
      schema?.documents.some((d) => d.available && d.id === id),
    );
    const signature = JSON.stringify([op?.preparation_id, product, values, attachments]);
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
      error: forms[index].error ?? progress[index]?.error,
    };
  });
  type Row = (typeof rows)[number];
  async function act(row: Row, action: "review" | "preview" | "cashmeDraft") {
    const { bank, product, values, attachments, signature, checked } = row;
    const call = <T,>(data: object) => bankCall<T>({ lead, institution: bank, ...data });
    if (action === "preview" || action === "cashmeDraft") {
      if (!checked || Object.keys(checked.review.pending).length) return;
      await call({
        action,
        values,
        attachments,
        eligibility: checked.analysis,
        revision: checked.review.revision,
        ...(action === "cashmeDraft" ? { saveDraft: true } : {}),
      });
    } else {
      const prepared = await call<BankOperation>({
        action: "prepare",
        product,
        attachments,
        analyzeDocuments: analyze,
      });
      let current = await call<Progress>({ action: "progress" });
      for (
        let i = 0;
        i < 45 && current.prepared && ["running", "queued"].includes(current.prepared.status);
        i++
      ) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        current = await call<Progress>({ action: "progress" });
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
                  row.fields.map((f) => [sharedKey(f, common), bankValue(f, common)]),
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
    setBusy(true);
    try {
      setSaveError("");
      if (action === "review") {
        const saved = await bankCall<{ revision: number }>({
          lead,
          action: "saveReview",
          product: official,
          revision,
          edits,
          documents: selectedDocs,
        });
        setRevision(saved.revision);
      }
      await Promise.all(
        chosen.map(async (row) => {
          setMessages((old) => ({
            ...old,
            [row.bank]: action === "preview" ? "Solicitando a prévia…" : "",
          }));
          try {
            await act(row, action);
            if (action === "preview")
              setMessages((old) => ({ ...old, [row.bank]: "Prévia solicitada." }));
          } catch (e) {
            setMessages((old) => ({
              ...old,
              [row.bank]: e instanceof Error ? e.message : "Operação indisponível.",
            }));
          }
        }),
      );
      await qc.invalidateQueries({ queryKey: ["bank-lead", lead] });
      await qc.invalidateQueries({ queryKey: ["bank-progress", lead] });
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Falha ao salvar revisão.");
    } finally {
      setBusy(false);
    }
  }
  if (!rows.length) return null;
  const ready = rows.filter(
    (row) =>
      row.checked &&
      !Object.keys(row.checked.review.pending).length &&
      row.schema?.preview_available &&
      !["queued", "running"].includes(row.progressData?.preview?.status ?? "") &&
      (row.bank === "galleria" ||
        row.progressData?.preview?.status !== "completed" ||
        row.progressData.preview.result?.revision !== row.checked.review.revision),
  );
  return (
    <section className="space-y-5">
      {saveError && <p role="alert">{saveError}</p>}
      <fieldset disabled={busy} className="space-y-4 rounded-xl border bg-card p-5">
        <legend className="px-2 font-semibold">Conferir e completar dados</legend>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from(controls, ([key, f]) => {
            const errors = rows.flatMap((r) =>
              r.fields
                .filter(
                  (field) =>
                    sharedKey(field, common) === key && r.checked?.review.pending[field.key],
                )
                .map((field) => banks[r.bank] + " · " + r.checked!.review.pending[field.key]),
            );
            return (
              <label key={key} className="text-sm">
                {f.label}
                {f.required ? " *" : ""}
                {f.banks.length === 1 && rows.length > 1 && <small> · {banks[f.banks[0]]}</small>}
                {f.choices.size ? (
                  <select
                    className={inputClass}
                    value={common[key] ?? ""}
                    onChange={(e) => setEdits({ ...edits, [key]: e.target.value })}
                  >
                    <option value="">Selecione</option>
                    {[...f.choices].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    className={inputClass}
                    readOnly={key === "galleria_responsible"}
                    type={f.type === "date" ? "date" : "text"}
                    value={common[key] ?? ""}
                    onChange={(e) => setEdits({ ...edits, [key]: e.target.value })}
                  />
                )}
                {errors.map((message) => (
                  <small className="text-destructive" key={message}>
                    {message}{" "}
                  </small>
                ))}
              </label>
            );
          })}
        </div>
        <details>
          <summary>Documentos disponíveis no Nextcloud ({documents.size})</summary>
          {[...documents].map(([id, name]) => (
            <label className="block" key={id}>
              <input
                type="checkbox"
                checked={selectedDocs.includes(id)}
                onChange={(e) =>
                  setDocs(
                    e.target.checked ? [...selectedDocs, id] : selectedDocs.filter((x) => x !== id),
                  )
                }
              />{" "}
              {name}
            </label>
          ))}
          <label className="block">
            <input
              type="checkbox"
              checked={analyze}
              onChange={(e) => setAnalyze(e.target.checked)}
            />{" "}
            Analisar documentos selecionados
          </label>
        </details>
        <Button
          disabled={!client || busy || rows.some((r) => !r.schema)}
          onClick={() => void execute(rows, "review")}
        >
          Revisar instituições
        </Button>
        {!client && <p role="status">Vincule a pasta do cliente para iniciar a revisão.</p>}
        {rows
          .filter((r) => !r.schema)
          .map((r) => (
            <p key={r.bank} role="status">
              {banks[r.bank]} · {r.error?.message || "Carregando os campos da instituição…"}
            </p>
          ))}
        <p className="text-sm text-muted-foreground">
          Prepara os dados, verifica as pendências e consulta os limites de crédito de cada
          instituição.
        </p>
      </fieldset>
      <div className="grid gap-3 lg:grid-cols-2">
        {rows.map((r) => (
          <article key={r.bank} className="space-y-3 rounded-xl border bg-card p-4">
            <h3 className="font-semibold">{banks[r.bank]}</h3>
            {(r.error || messages[r.bank]) && (
              <p role="alert">{messages[r.bank] || r.error?.message}</p>
            )}
            <p role="status">
              {r.progressData?.preview
                ? "Prévia · " + progressLabels[r.progressData.preview.status]
                : ready.includes(r)
                  ? "Pronto para prévia"
                  : busy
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
              <p>{r.schema.portal_limit} O CRM não cria rascunho bancário para esta modalidade.</p>
            )}
            {!r.checked &&
              r.fields
                .filter((f) => f.required && !r.values[f.key])
                .map((f) => (
                  <p key={f.key} className="text-destructive">
                    {f.label} · Preenchimento obrigatório
                  </p>
                ))}
            {r.checked?.ltv && <LtvResult result={r.checked.ltv} />}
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
            {r.schema?.checklist.items
              .filter((d) => d.state !== "available")
              .map((d) => (
                <p key={d.id}>{d.rule.document_type} · Documento a conferir</p>
              ))}
            {r.checked &&
              Object.entries(r.checked.review.pending).map(([key, value]) => (
                <p className="text-destructive" key={key}>
                  {r.fields.find((f) => f.key === key)?.label ?? key} · {value.replaceAll("_", " ")}
                </p>
              ))}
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
            {r.bank === "galleria" &&
              r.op?.preview_id &&
              r.schema?.preview_available &&
              ["completed", "failed"].includes(r.progressData?.preview?.status ?? "") &&
              (r.checked ? (
                <Button
                  disabled={busy || !ready.includes(r)}
                  onClick={() => void execute([r], "preview")}
                >
                  Reexecutar prévia no portal Galleria
                </Button>
              ) : (
                <Button disabled={busy || !client} onClick={() => void execute([r], "review")}>
                  Revisar dados para reexecutar no Galleria
                </Button>
              ))}
            {r.bank === "cashme" && r.schema?.sfi_draft_available && !r.op?.proposal_id && (
              <div className="space-y-2">
                <Button
                  variant="outline"
                  disabled={
                    busy ||
                    !r.checked ||
                    !!Object.keys(r.checked.review.pending).length ||
                    !!r.progressData?.draft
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
                <p>
                  O rascunho pode receber RG e comprovante de residência em PDF selecionados na
                  revisão.
                </p>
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
                    {r.progressData.draft.error && <p role="alert">{r.progressData.draft.error}</p>}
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
                        queued={r.progressData.draft.status === "queued"}
                        phase={r.progressData.draft.progress?.browser_phase}
                      />
                    )}
                  </>
                )}
              </div>
            )}
            {r.progressData?.preview?.result?.preview_mode === "official_portal" && (
              <p>Portal oficial · https://parceiros.galleriabank.com.br/ · Submissão bloqueada</p>
            )}
            {r.progressData?.preview?.result?.preview_mode === "isolated_fixture" && (
              <p>Histórico de simulação local</p>
            )}
            {r.progressData?.preview?.error && <p role="alert">{r.progressData.preview.error}</p>}
            {["queued", "running"].includes(r.progressData?.preview?.status ?? "") &&
              r.op?.preview_id && (
                <LiveView
                  fields={r.fields}
                  key={r.op.preview_id}
                  lead={lead}
                  bank={r.bank}
                  id={r.op.preview_id}
                  queued={r.progressData?.preview?.status === "queued"}
                  phase={r.progressData?.preview?.progress?.browser_phase}
                />
              )}
            {r.bank === "galleria" &&
              r.progressData?.preview?.status === "completed" &&
              r.progressData.preview.result?.preview_mode === "official_portal" &&
              Array.isArray(r.progressData.preview.result.portal_steps) &&
              r.progressData.preview.result.portal_steps.includes("Revisão final") && (
                <p role="status">
                  Prévia concluída. Formulários preenchidos no portal oficial. Proposta NÃO enviada.
                </p>
              )}
            {r.bank === "cashme" &&
              r.product === "REAL_ESTATE_FINANCING" &&
              r.progressData?.preview?.status === "completed" &&
              r.progressData.preview.result?.eligibility_divergence === false &&
              Array.isArray(r.progressData.preview.result.verified_fields) && (
                <p role="status">
                  Prévia concluída no simulador CashMe.{" "}
                  {r.progressData.preview.result.verified_fields.length} campos conferidos. Nenhum
                  rascunho criado ou proposta enviada.
                </p>
              )}
            {r.progressData?.preview?.result && (
              <details>
                <summary>Resultado da conferência</summary>
                {Array.isArray(r.progressData.preview.result.documents) &&
                  r.progressData.preview.result.documents.length > 0 && (
                    <p>
                      Anexos confirmados no portal:{" "}
                      {
                        r.progressData.preview.result.documents.filter(
                          (doc) => doc?.state === "confirmado_no_portal",
                        ).length
                      }{" "}
                      de {r.progressData.preview.result.documents.length}.
                    </p>
                  )}
                <ul>
                  {Object.entries(r.progressData.preview.result.field_errors ?? {}).map(
                    ([k, v]) => (
                      <li key={k}>
                        {r.fields.find((field) => field.key === k)?.label ?? k} · {String(v)}
                      </li>
                    ),
                  )}
                </ul>
                <p>
                  {Array.isArray(r.progressData.preview.result.verified_fields)
                    ? r.progressData.preview.result.verified_fields.length
                    : 0}{" "}
                  campos conferidos.
                </p>
              </details>
            )}
          </article>
        ))}
      </div>
      <Button disabled={busy || !ready.length} onClick={() => void execute(ready, "preview")}>
        Executar prévias ({ready.length})
      </Button>
      <p className="text-sm text-muted-foreground">
        Abre os navegadores em fila para conferir os campos. O envio bancário permanece bloqueado.
      </p>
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
      {Object.entries({
        minimum_valuation: "Avaliação mínima necessária",
        minimum_entry: "Entrada mínima",
        minimum_reduction: "Redução mínima",
        base: "Base de cálculo",
      }).map(
        ([key, label]) =>
          result[key] != null && (
            <div key={key}>
              <dt className="inline">{label} </dt>
              <dd className="inline">{fmtBRL(Number(result[key]))}</dd>
            </div>
          ),
      )}
      {typeof result.rule === "object" &&
        result.rule !== null &&
        "maximum_ltv" in result.rule &&
        result.rule.maximum_ltv != null && (
          <div>Limite da instituição {Number(result.rule.maximum_ltv) * 100}%</div>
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
