import { useState, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { bankCall } from "@/lib/bank-integration/browser";
import { banks, type Bank } from "@/lib/bank-integration/contract";
import type { Selection } from "@/lib/bank-integration/portfolio";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

const institutions = Object.keys(banks) as Bank[];
const situations = {
  create: "Criar lead e vincular",
  link: "Vincular lead existente",
  refresh: "Já vinculada",
  review: "Revisão individual",
};
const jobLabels: Record<string, string> = {
  queued: "Na fila",
  running: "Consultando",
  completed: "Leitura concluída",
  partial_failed: "Leitura parcial",
  failed: "Falha na leitura",
};

type Row = Pick<Selection, "institution" | "proposal" | "revision" | "seen" | "lead"> & {
  situation: Selection["decision"];
  name: string | null;
  product: string | null;
  status: string | null;
  updated: string | null;
  documentEnd: string | null;
  candidates: { id: string; client_name: string }[];
};
type Coverage = {
  institution: Bank;
  total?: number;
  last_success?: string | null;
  error?: string;
  job?: {
    status: string;
    proposals_found: number;
    proposals_processed: number;
    proposals_failed: number;
    finished_at: string | null;
    errors: { reason: string }[];
  } | null;
};
type Result = {
  result: "created" | "linked" | "already" | "failed";
  institution: Bank;
  proposal: string;
  error?: string;
};
const date = (value?: string | null) => (value ? new Date(value).toLocaleString("pt-BR") : "—");
const keyOf = (value: { institution: Bank; proposal: string }) =>
  value.institution + "/" + value.proposal;

export function BankPortfolioImport() {
  const cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"collect" | "select" | "confirm" | "report">("collect");
  const [selected, setSelected] = useState<Bank[]>(institutions);
  const [tab, setTab] = useState<Bank>("creditas");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("id");
  const [filter, setFilter] = useState("");
  const [picks, setPicks] = useState<Record<string, Row>>({});
  const [manual, setManual] = useState<Row | null>(null);
  const [lead, setLead] = useState("");
  const [reason, setReason] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [pending, setPending] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [error, setError] = useState("");
  const cancel = useRef(false);
  const [mfa, setMfa] = useState(false);
  const [code, setCode] = useState("");
  const [factor, setFactor] = useState<{ id: string; qr?: string } | null>(null);

  const coverage = useQuery({
    queryKey: ["portfolio-coverage", selected],
    enabled: open && mfa && selected.length > 0,
    queryFn: ({ signal }) =>
      bankCall<Coverage[]>({ action: "portfolioCoverage", institutions: selected }, signal),
    refetchInterval: (state) =>
      state.state.data?.some(({ job }) => job?.status === "queued" || job?.status === "running")
        ? 4000
        : false,
    retry: false,
  });
  const list = useQuery({
    queryKey: ["portfolio-list", tab, page, query, sort],
    enabled: open && mfa && step === "select",
    queryFn: ({ signal }) =>
      bankCall<{ items: Row[]; total: number }>(
        {
          action: "portfolioList",
          institution: tab,
          page,
          q: query,
          sort,
        },
        signal,
      ),
    retry: false,
  });
  const picksList = Object.values(picks);
  const rows = (list.data?.items ?? []).filter((row) => !filter || row.situation === filter);

  async function unlock() {
    setError("");
    try {
      const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assurance.error) throw assurance.error;
      if (assurance.data.currentLevel === "aal2") {
        setMfa(true);
        return;
      }
      const listed = await supabase.auth.mfa.listFactors();
      if (listed.error) throw listed.error;
      const verified = listed.data.totp.find((entry) => entry.status === "verified");
      if (verified) {
        setFactor({ id: verified.id });
        return;
      }
      const enrolled = await supabase.auth.mfa.enroll({ factorType: "totp" });
      if (enrolled.error) throw enrolled.error;
      setFactor({ id: enrolled.data.id, qr: enrolled.data.totp.qr_code });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Falha ao iniciar o MFA.");
    }
  }

  async function start() {
    setError("");
    setPending(true);
    try {
      const outcome = await bankCall<Coverage[]>({
        action: "portfolioStart",
        institutions: selected,
      });
      cache.setQueryData(["portfolio-coverage", selected], outcome);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Falha ao iniciar a consulta.");
    } finally {
      setPending(false);
    }
  }

  async function commit(entries: Selection[]) {
    cancel.current = false;
    setCancelled(false);
    setPending(true);
    setError("");
    setResults([]);
    setStep("report");
    const batch = crypto.randomUUID();
    try {
      for (let offset = 0; offset < entries.length && !cancel.current; offset += 2) {
        const items = entries.slice(offset, offset + 2);
        const reply = await bankCall<Result[]>({ action: "portfolioImport", batch, items });
        setResults((previous) => [...previous, ...reply]);
        setPicks((previous) => {
          const remaining = { ...previous };
          for (const result of reply)
            if (result.result !== "failed") delete remaining[keyOf(result)];
          return remaining;
        });
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "A importação foi interrompida.");
    } finally {
      setCancelled(cancel.current);
      setPending(false);
      setManual(null);
      void cache.invalidateQueries({ queryKey: ["portfolio-list"] });
      void cache.invalidateQueries({ queryKey: ["bank-board"] });
      void cache.invalidateQueries({ queryKey: ["leads-list"] });
    }
  }

  if (!open)
    return (
      <Button
        variant="outline"
        className="mb-4"
        onClick={() => {
          setOpen(true);
          void supabase.auth.mfa
            .getAuthenticatorAssuranceLevel()
            .then(({ data }) => setMfa(data?.currentLevel === "aal2"));
        }}
      >
        Importar operações bancárias
      </Button>
    );

  return (
    <Card className="mb-5 space-y-4 p-4 sm:p-6">
      <header className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Importar operações bancárias</h2>
        <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
          Fechar
        </Button>
      </header>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!mfa ? (
        <div className="space-y-3">
          <p>Use seu aplicativo autenticador para confirmar o acesso às carteiras.</p>
          {!factor && <Button onClick={() => void unlock()}>Confirmar acesso com MFA</Button>}
          {factor && (
            <form
              className="space-y-3"
              onSubmit={async (event) => {
                event.preventDefault();
                setError("");
                const result = await supabase.auth.mfa.challengeAndVerify({
                  factorId: factor.id,
                  code,
                });
                if (result.error)
                  setError("Código inválido ou expirado. Confira e tente novamente.");
                else {
                  setMfa(true);
                  setFactor(null);
                  setCode("");
                }
              }}
            >
              {factor.qr && (
                <img
                  src={factor.qr}
                  alt="Código QR para cadastrar o autenticador"
                  className="size-48"
                />
              )}
              <Input
                aria-label="Código do autenticador"
                className="max-w-48"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              />
              <Button disabled={code.length !== 6}>Validar código</Button>
            </form>
          )}
        </div>
      ) : (
        <>
          <nav aria-label="Etapas da importação" className="flex flex-wrap gap-2">
            {(
              [
                ["collect", "Consultar"],
                ["select", "Selecionar"],
                ["confirm", "Revisar"],
                ["report", "Resultado"],
              ] as const
            ).map(([id, label]) => (
              <Button
                key={id}
                size="sm"
                variant={step === id ? "default" : "outline"}
                disabled={
                  pending ||
                  (id === "confirm" && !picksList.length) ||
                  (id === "report" && !results.length)
                }
                onClick={() => setStep(id)}
              >
                {label}
              </Button>
            ))}
          </nav>
          {step === "collect" && (
            <>
              <div className="flex flex-wrap gap-4">
                {institutions.map((institution) => (
                  <label key={institution} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selected.includes(institution)}
                      onChange={(event) => {
                        const next = event.target.checked
                          ? [...selected, institution]
                          : selected.filter((value) => value !== institution);
                        setSelected(next);
                        if (!next.includes(tab) && next[0]) setTab(next[0]);
                        setPage(1);
                      }}
                    />
                    {banks[institution]}
                  </label>
                ))}
              </div>
              <Button disabled={!selected.length || pending} onClick={() => void start()}>
                {pending ? "Enfileirando…" : "Consultar selecionadas"}
              </Button>
            </>
          )}
          {(step === "collect" || step === "report") && (
            <div className="grid gap-3 sm:grid-cols-3">
              {coverage.isFetching && !coverage.data && <Skeleton className="h-20" />}
              {coverage.error && <p role="alert">{coverage.error.message}</p>}
              {coverage.data?.map(({ institution, job, total, last_success, error: problem }) => (
                <section className="rounded-md border p-3 text-sm" key={institution}>
                  <h3 className="font-medium">{banks[institution]}</h3>
                  <p>{problem ?? (job ? jobLabels[job.status] : "Sem leitura registrada")}</p>
                  {job && (
                    <p>
                      Encontradas na leitura {job.proposals_found} · Processadas{" "}
                      {job.proposals_processed} · Falhas {job.proposals_failed}
                    </p>
                  )}
                  {job && job.status === "running" && job.proposals_found > 0 && (
                    <progress
                      className="w-full"
                      max={job.proposals_found}
                      value={Math.min(job.proposals_found, job.proposals_processed)}
                    />
                  )}
                  <p>Operações armazenadas {total ?? "—"}</p>
                  <p>Última leitura completa {date(last_success)}</p>
                  {job?.finished_at && <p>Fim da consulta {date(job.finished_at)}</p>}
                  {job && ["failed", "partial_failed"].includes(job.status) && (
                    <p className="text-destructive">
                      Carteira possivelmente desatualizada.{" "}
                      {job.errors.some((e) => e.reason === "authentication_required")
                        ? "Autenticação pendente."
                        : "A consulta não confirmou a cobertura integral."}
                    </p>
                  )}
                </section>
              ))}
            </div>
          )}
          {step === "select" && (
            <>
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  setQuery(search);
                  setPage(1);
                }}
              >
                <label className="text-sm">
                  Instituição
                  <select
                    className="block rounded border bg-background p-2"
                    value={tab}
                    onChange={(event) => {
                      setTab(event.target.value as Bank);
                      setPage(1);
                    }}
                  >
                    {(selected.length ? selected : institutions).map((institution) => (
                      <option key={institution} value={institution}>
                        {banks[institution]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  Cliente ou proposta
                  <Input
                    value={search}
                    maxLength={120}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </label>
                <Button size="sm" variant="outline">
                  Pesquisar
                </Button>
                <label className="text-sm">
                  Ordenar por
                  <select
                    className="block rounded border bg-background p-2"
                    value={sort}
                    onChange={(event) => {
                      setSort(event.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="id">Proposta</option>
                    <option value="name">Cliente</option>
                    <option value="updated">Última consulta</option>
                    <option value="status">Status</option>
                  </select>
                </label>
                <label className="text-sm">
                  Situação nesta página
                  <select
                    className="block rounded border bg-background p-2"
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                  >
                    <option value="">Todas</option>
                    {Object.entries(situations).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </form>
              {list.isFetching && <Skeleton className="h-32" />}
              {list.error && <p role="alert">{list.error.message}</p>}
              {list.data && !rows.length && (
                <p>Nenhuma proposta nesta página para os filtros selecionados.</p>
              )}
              {!!rows.length && (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[46rem] text-left text-sm">
                    <thead>
                      <tr>
                        <th className="p-2">
                          <input
                            type="checkbox"
                            aria-label="Selecionar casos elegíveis da página"
                            checked={
                              rows.some((row) => row.situation !== "review") &&
                              rows
                                .filter((row) => row.situation !== "review")
                                .every((row) => picks[keyOf(row)])
                            }
                            onChange={(event) => {
                              const check = event.target.checked;
                              const next = { ...picks };
                              for (const row of rows.filter(
                                (entry) => entry.situation !== "review",
                              )) {
                                if (check) next[keyOf(row)] = row;
                                else delete next[keyOf(row)];
                              }
                              setPicks(next);
                            }}
                          />
                        </th>
                        {[
                          "Cliente",
                          "Proposta",
                          "Produto",
                          "Status",
                          "Atualização no banco",
                          "Ação",
                        ].map((column) => (
                          <th className="p-2" key={column}>
                            {column}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr className="border-t" key={keyOf(row)}>
                          <td className="p-2">
                            {row.situation !== "review" && (
                              <input
                                type="checkbox"
                                aria-label={"Selecionar proposta " + row.proposal}
                                checked={!!picks[keyOf(row)]}
                                onChange={(event) => {
                                  const next = { ...picks };
                                  if (event.target.checked) next[keyOf(row)] = row;
                                  else delete next[keyOf(row)];
                                  setPicks(next);
                                }}
                              />
                            )}
                          </td>
                          <td className="p-2">
                            {row.name ?? "Titular indisponível"}
                            {row.documentEnd && (
                              <small className="block text-muted-foreground">
                                Documento final {row.documentEnd}
                              </small>
                            )}
                          </td>
                          <td className="p-2">{row.proposal}</td>
                          <td className="p-2">{row.product ?? "—"}</td>
                          <td className="p-2">{row.status ?? "—"}</td>
                          <td className="p-2">{date(row.updated)}</td>
                          <td className="p-2">
                            {row.situation === "review" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setManual(row);
                                  setLead("");
                                  setReason("");
                                }}
                              >
                                Revisar
                              </Button>
                            ) : (
                              <>
                                {situations[row.situation]}
                                {row.lead && (
                                  <Link
                                    className="block underline"
                                    to="/leads/$id"
                                    params={{ id: row.lead }}
                                  >
                                    Abrir lead
                                  </Link>
                                )}
                              </>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <footer className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  Anterior
                </Button>
                <span className="text-sm">
                  Página {page} · {list.data?.total ?? "—"} operações
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page * 20 >= (list.data?.total ?? 0)}
                  onClick={() => setPage(page + 1)}
                >
                  Seguinte
                </Button>
                <Button size="sm" disabled={!picksList.length} onClick={() => setStep("confirm")}>
                  Revisar seleção ({picksList.length})
                </Button>
              </footer>
              {manual && (
                <form
                  className="space-y-2 rounded border p-4"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void commit([{ ...manual, decision: "review", lead: lead.trim(), reason }]);
                  }}
                >
                  <h3 className="font-medium">
                    Revisar {banks[manual.institution]} · {manual.proposal}
                  </h3>
                  {manual.candidates.map((candidate) => (
                    <label className="block" key={candidate.id}>
                      <input
                        type="radio"
                        checked={lead === candidate.id}
                        onChange={() => setLead(candidate.id)}
                      />{" "}
                      <Link to="/leads/$id" params={{ id: candidate.id }}>
                        {candidate.client_name}
                      </Link>
                    </label>
                  ))}
                  <label className="block text-sm">
                    ID do lead confirmado
                    <Input
                      required
                      value={lead}
                      onChange={(event) => setLead(event.target.value)}
                    />
                  </label>
                  <label className="block text-sm">
                    Evidência usada para confirmar o titular
                    <Input
                      required
                      minLength={8}
                      maxLength={500}
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                    />
                  </label>
                  <Button>Confirmar vínculo individual</Button>{" "}
                  <Button type="button" variant="outline" onClick={() => setManual(null)}>
                    Fechar revisão
                  </Button>
                </form>
              )}
            </>
          )}
          {step === "confirm" && (
            <>
              <ul className="space-y-1 text-sm">
                {picksList.map((row) => (
                  <li key={keyOf(row)}>
                    {banks[row.institution]} · {row.proposal} · {row.name ?? "Titular indisponível"}{" "}
                    · {situations[row.situation]}
                  </li>
                ))}
              </ul>
              <Button
                disabled={!picksList.length}
                onClick={() =>
                  void commit(picksList.map((row) => ({ ...row, decision: row.situation })))
                }
              >
                Aprovar importação
              </Button>
            </>
          )}
          {step === "report" && (
            <>
              <p aria-live="polite" className="text-sm">
                {pending
                  ? "Importação em andamento."
                  : cancelled
                    ? "Importação interrompida após o lote em execução."
                    : "Processamento encerrado."}{" "}
                {results.filter((r) => r.result === "created").length} leads criados ·{" "}
                {results.filter((r) => r.result === "created" || r.result === "linked").length}{" "}
                propostas vinculadas · {results.filter((r) => r.result === "linked").length}{" "}
                propostas vinculadas a leads existentes ·{" "}
                {results.filter((r) => r.result === "already").length} operações já vinculadas ·{" "}
                {results.filter((r) => r.result === "failed").length} falhas
              </p>
              {pending && (
                <Button
                  variant="outline"
                  onClick={() => {
                    cancel.current = true;
                    setCancelled(true);
                  }}
                  disabled={cancelled}
                >
                  Parar após este lote
                </Button>
              )}
              <ul className="text-sm text-destructive">
                {results
                  .filter((r) => r.error)
                  .map((r) => (
                    <li key={keyOf(r)}>
                      {banks[r.institution]} · {r.proposal} · {r.error}
                    </li>
                  ))}
              </ul>
            </>
          )}
        </>
      )}
    </Card>
  );
}
