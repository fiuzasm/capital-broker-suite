import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { fmtDate } from "@/lib/format";
import { PRODUCT, type Opportunity } from "@/lib/credit-integration/contract";
import { statusLabels } from "@/lib/credit-integration/labels";

type Status = keyof typeof statusLabels;
type Origin = Opportunity["origin"];
type QueuePage = { rows: Row[]; page: number; has_more: boolean };
type QueueFilters = {
  search: string;
  status: Status | "";
  origin: Origin | "";
  product: "" | typeof PRODUCT;
  organization: string;
  broker: string;
};
const blankFilters: QueueFilters = {
  search: "",
  status: "",
  origin: "",
  product: "",
  organization: "",
  broker: "",
};
const productLabel = "Financiamento imobiliário";
type Row = {
  id: string;
  revision: number;
  status: Status;
  assigned_to: string | null;
  updated_at: string;
  payload: Omit<Opportunity, "event_id" | "type"> | null;
  history?: { type: string; status: Status; at: string }[] | null;
};

const next: Partial<Record<Status, Status[]>> = {
  received: ["in_service", "not_interested", "closed"],
  in_service: ["qualifying", "not_interested", "closed"],
  qualifying: ["qualified", "not_interested", "closed"],
  qualified: ["formalization_pending", "not_interested", "closed"],
  formalization_pending: ["closed"],
};
const currency = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const origin = {
  site_property: "Anúncio do imóvel",
  site_financing: "Página de financiamento",
  showcase: "Vitrine do corretor",
  panel: "Painel",
};

async function operatorRequest<T>(action: string, body: unknown): Promise<T> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("Sessão indisponível.");
  const res = await fetch("/api/credit-operation/" + action, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + data.session.access_token,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const error =
      res.status === 403
        ? "Acesso indisponível. Confira seu perfil e autenticação em duas etapas."
        : res.status === 409
          ? "O estado mudou ou a transição está indisponível. Atualize a consulta."
          : "A fila de oportunidades está indisponível no momento.";
    throw new Error(error);
  }
  return res.json();
}

export const Route = createFileRoute("/_app/credit-opportunities")({
  component: CreditOpportunities,
});

function CreditOpportunities() {
  const [draft, setDraft] = useState<QueueFilters>(blankFilters);
  const [filters, setFilters] = useState<QueueFilters>(blankFilters);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [evidence, setEvidence] = useState("");
  const list = useQuery({
    queryKey: ["credit-opportunities", filters, page],
    queryFn: () =>
      operatorRequest<QueuePage>("list", {
        search: filters.search.trim(),
        status: filters.status || null,
        origin: filters.origin || null,
        product: filters.product || null,
        organization: filters.organization.trim(),
        broker: filters.broker.trim() || null,
        id: null,
        page,
      }),
    retry: false,
    networkMode: "always",
  });
  const detail = useQuery<Row[]>({
    queryKey: ["credit-opportunity", selected],
    queryFn: () => operatorRequest<Row[]>("list", { search: "", status: null, id: selected }),
    enabled: selected !== null,
    retry: false,
    networkMode: "always",
  });
  const operation = useMutation({
    mutationFn: ({ row, state, assign }: { row: Row; state: Status; assign: boolean }) =>
      operatorRequest("update", {
        id: row.id,
        revision: row.revision,
        state,
        assign,
        ...(state === "formalization_pending" && !assign ? { evidence } : {}),
      }),
    onSuccess: async () => {
      setEvidence("");
      await Promise.all([list.refetch(), detail.refetch()]);
    },
  });
  const row = detail.data?.[0];

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSelected(null);
    setFilters(draft);
  }

  return (
    <PageContainer>
      <PageHeader
        title="Oportunidades de crédito"
        description="Financiamento para aquisição de imóvel · FCC Imob"
      />
      <Card className="p-4 sm:p-5">
        <form className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" onSubmit={submitSearch}>
          <label className="grid gap-1 text-sm">
            Interessado ou referência
            <Input
              className="min-h-11"
              value={draft.search}
              onChange={(event) => setDraft({ ...draft, search: event.target.value })}
              maxLength={160}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Estado comercial
            <select
              className="min-h-11 rounded-md border bg-background px-3"
              value={draft.status}
              onChange={(event) =>
                setDraft({ ...draft, status: event.target.value as Status | "" })
              }
            >
              <option value="">Todos</option>
              {Object.entries(statusLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Canal da FCC Imob
            <select
              className="min-h-11 rounded-md border bg-background px-3"
              value={draft.origin}
              onChange={(event) =>
                setDraft({ ...draft, origin: event.target.value as Origin | "" })
              }
            >
              <option value="">Todos</option>
              {Object.entries(origin).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Produto
            <select
              className="min-h-11 rounded-md border bg-background px-3"
              value={draft.product}
              onChange={(event) =>
                setDraft({ ...draft, product: event.target.value as QueueFilters["product"] })
              }
            >
              <option value="">Todos</option>
              <option value={PRODUCT}>{productLabel}</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Imobiliária
            <Input
              className="min-h-11"
              value={draft.organization}
              onChange={(event) => setDraft({ ...draft, organization: event.target.value })}
              maxLength={160}
            />
          </label>
          <label className="grid gap-1 text-sm">
            ID do corretor originador
            <Input
              className="min-h-11"
              pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
              value={draft.broker}
              onChange={(event) => setDraft({ ...draft, broker: event.target.value })}
            />
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-3">
            <Button type="submit" className="min-h-11">
              Buscar
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                setDraft(blankFilters);
                setFilters(blankFilters);
                setPage(1);
                setSelected(null);
              }}
            >
              Limpar
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              onClick={() => {
                void list.refetch();
                if (selected) void detail.refetch();
              }}
            >
              Atualizar
            </Button>
          </div>
        </form>
      </Card>

      {list.isPending && <p role="status">Carregando oportunidades…</p>}
      {list.error && <p role="alert">{list.error.message}</p>}
      {list.data && (
        <Card>
          <h2 className="border-b px-5 py-4 font-serif text-xl font-semibold">
            Fila de atendimento
          </h2>
          {list.data.rows.length === 0 && (
            <p className="p-5 text-sm text-muted-foreground">Nenhuma oportunidade encontrada.</p>
          )}
          <ul className="divide-y">
            {list.data.rows.map((item) => (
              <li
                key={item.id}
                className="grid gap-2 px-5 py-3 text-sm sm:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))] sm:items-center"
              >
                <div className="min-w-0">
                  <Button
                    variant="link"
                    className="min-h-11 max-w-full whitespace-normal break-words px-0 text-left"
                    aria-expanded={selected === item.id}
                    onClick={() => {
                      setSelected(item.id);
                      setEvidence("");
                      operation.reset();
                    }}
                  >
                    {item.payload?.interested.name ?? "Oportunidade suprimida"}
                  </Button>
                  <p className="break-words text-xs text-muted-foreground">
                    {item.payload?.organization}
                  </p>
                </div>
                <p className="text-muted-foreground">
                  {item.payload ? origin[item.payload.origin] : "FCC Imob"}
                </p>
                <p className="break-words tabular-nums">
                  {item.payload ? currency(item.payload.requested_cents) : "—"}
                </p>
                <p className="font-medium">{statusLabels[item.status]}</p>
              </li>
            ))}
          </ul>
          {(page > 1 || list.data.has_more) && (
            <nav
              aria-label="Paginação da fila"
              className="flex flex-wrap items-center gap-3 border-t px-5 py-3 text-sm"
            >
              <Button
                variant="outline"
                disabled={page === 1}
                onClick={() => {
                  setPage(page - 1);
                  setSelected(null);
                }}
              >
                Anterior
              </Button>
              <span>Página {list.data.page}</span>
              <Button
                variant="outline"
                disabled={!list.data.has_more || page >= 10000}
                onClick={() => {
                  setPage(page + 1);
                  setSelected(null);
                }}
              >
                Próxima
              </Button>
            </nav>
          )}
        </Card>
      )}

      {selected && detail.isPending && <p role="status">Carregando detalhes…</p>}
      {detail.error && <p role="alert">{detail.error.message}</p>}
      {row && (
        <Card className="grid min-w-0 gap-3 break-words p-5">
          <h2 className="text-lg font-semibold">
            {row.payload?.interested.name ?? "Oportunidade suprimida"}
          </h2>
          <p>
            {statusLabels[row.status]} · Atualizada em {fmtDate(row.updated_at)}
          </p>
          <p className="break-all text-sm text-muted-foreground">{row.id}</p>
          {row.payload && (
            <>
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt>Produto</dt>
                  <dd>{productLabel}</dd>
                </div>
                <div>
                  <dt>Canal de origem</dt>
                  <dd>{origin[row.payload.origin]} · FCC Imob</dd>
                </div>
                <div>
                  <dt>Organização originadora</dt>
                  <dd>{row.payload.organization}</dd>
                </div>
                <div>
                  <dt>E-mail autorizado</dt>
                  <dd>{row.payload.interested.email}</dd>
                </div>
                <div>
                  <dt>Valor do imóvel</dt>
                  <dd>{currency(row.payload.property_cents)}</dd>
                </div>
                <div>
                  <dt>Entrada</dt>
                  <dd>{currency(row.payload.down_cents)}</dd>
                </div>
                {row.payload.property_type && (
                  <div>
                    <dt>Tipo de imóvel</dt>
                    <dd>{row.payload.property_type}</dd>
                  </div>
                )}
                {row.payload.location && (
                  <div>
                    <dt>Localização</dt>
                    <dd>{row.payload.location}</dd>
                  </div>
                )}
                {row.payload.requested_term_months && (
                  <div>
                    <dt>Prazo pretendido</dt>
                    <dd>{row.payload.requested_term_months} meses</dd>
                  </div>
                )}
                <div>
                  <dt>Corretor originador</dt>
                  <dd>{row.payload.broker_id ?? "Sem atribuição confirmada"}</dd>
                </div>
                <div>
                  <dt>Responsável interno</dt>
                  <dd>{row.assigned_to ?? "Sem responsável"}</dd>
                </div>
                <div>
                  <dt>Autorização de contato</dt>
                  <dd>{fmtDate(row.payload.sharing.granted_at)}</dd>
                </div>
                <div>
                  <dt>Simulação de origem</dt>
                  <dd>{row.payload.simulation_id}</dd>
                </div>
              </dl>
              {row.payload.estimate && (
                <p>
                  Primeira parcela estimada na origem {currency(row.payload.estimate.first_cents)} ·{" "}
                  {row.payload.estimate.term_months} meses
                </p>
              )}
              {next[row.status]?.includes("formalization_pending") && (
                <label className="grid gap-1 text-sm">
                  Referência da autorização para formalização
                  <Input
                    value={evidence}
                    onChange={(event) => setEvidence(event.target.value)}
                    maxLength={160}
                  />
                </label>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={operation.isPending}
                  onClick={() => operation.mutate({ row, state: row.status, assign: true })}
                >
                  Assumir atendimento
                </Button>
                {next[row.status]?.map((state) => (
                  <Button
                    key={state}
                    variant="outline"
                    disabled={
                      operation.isPending ||
                      (state === "formalization_pending" && evidence.trim().length < 8)
                    }
                    onClick={() => operation.mutate({ row, state, assign: false })}
                  >
                    {statusLabels[state]}
                  </Button>
                ))}
              </div>
            </>
          )}
          {operation.error && <p role="alert">{operation.error.message}</p>}
          <h3 className="font-semibold">Histórico</h3>
          <ul className="grid gap-1 text-sm">
            {row.history?.map((event, index) => (
              <li key={index}>
                {fmtDate(event.at)} ·{" "}
                {event.type === "credit.opportunity.assignment_changed.v1"
                  ? "Responsável atualizado"
                  : statusLabels[event.status]}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </PageContainer>
  );
}
