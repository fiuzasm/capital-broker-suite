import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { fmtDate } from "@/lib/format";
import { type Opportunity } from "@/lib/credit-integration/contract";
import { statusLabels } from "@/lib/credit-integration/labels";

type Status = keyof typeof statusLabels;
type Row = {
  id: string;
  revision: number;
  status: Status;
  assigned_to: string | null;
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

async function operatorRequest(action: string, body: unknown) {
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
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status | "">("");
  const [selected, setSelected] = useState<string | null>(null);
  const [evidence, setEvidence] = useState("");
  const list = useQuery<Row[]>({
    queryKey: ["credit-opportunities", search, status],
    queryFn: () => operatorRequest("list", { search, status: status || null, id: null }),
    retry: false,
  });
  const detail = useQuery<Row[]>({
    queryKey: ["credit-opportunity", selected],
    queryFn: () => operatorRequest("list", { search: "", status: null, id: selected }),
    enabled: selected !== null,
    retry: false,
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
    setSearch(draft.trim());
  }

  return (
    <PageContainer>
      <PageHeader
        title="Oportunidades de crédito"
        description="Financiamento para aquisição de imóvel · FCC Imob"
      />
      <form className="flex flex-wrap items-end gap-2" onSubmit={submitSearch}>
        <label className="grid gap-1 text-sm">
          Interessado, organização ou referência
          <Input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={160} />
        </label>
        <label className="grid gap-1 text-sm">
          Estado
          <select
            className="h-10 rounded-md border bg-background px-3"
            value={status}
            onChange={(event) => setStatus(event.target.value as Status | "")}
          >
            <option value="">Todos</option>
            {Object.entries(statusLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit">Buscar</Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            void list.refetch();
            if (selected) void detail.refetch();
          }}
        >
          Atualizar
        </Button>
      </form>

      {list.isPending && <p role="status">Carregando oportunidades…</p>}
      {list.error && <p role="alert">{list.error.message}</p>}
      {list.data?.length === 0 && <p>Nenhuma oportunidade encontrada.</p>}
      {list.data && list.data.length > 0 && (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b">
                <th className="p-3">Interessado</th>
                <th className="p-3">Origem</th>
                <th className="p-3">Valor solicitado</th>
                <th className="p-3">Atendimento</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((item) => (
                <tr key={item.id} className="border-b">
                  <td className="p-3">
                    <Button
                      variant="link"
                      className="h-auto px-0"
                      onClick={() => {
                        setSelected(item.id);
                        setEvidence("");
                        operation.reset();
                      }}
                    >
                      {item.payload?.interested.name ?? "Oportunidade suprimida"}
                    </Button>
                    <div className="text-muted-foreground">{item.payload?.organization}</div>
                  </td>
                  <td className="p-3">{item.payload ? origin[item.payload.origin] : "FCC Imob"}</td>
                  <td className="p-3">
                    {item.payload ? currency(item.payload.requested_cents) : "—"}
                  </td>
                  <td className="p-3">{statusLabels[item.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {selected && detail.isPending && <p role="status">Carregando detalhes…</p>}
      {detail.error && <p role="alert">{detail.error.message}</p>}
      {row && (
        <Card className="grid gap-3 p-5">
          <h2 className="text-lg font-semibold">
            {row.payload?.interested.name ?? "Oportunidade suprimida"}
          </h2>
          <p>
            {statusLabels[row.status]} · {row.id}
          </p>
          {row.payload && (
            <>
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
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
