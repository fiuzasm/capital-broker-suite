import { partnerRpc } from "@/lib/partner-operations/operator";
import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { fmtDate } from "@/lib/format";

const statuses = {
  new: "Novo lead",
  waiting_contact: "Aguardando contato",
  in_service: "Em atendimento",
  qualified: "Qualificado",
  negotiation: "Em negociação",
  converted: "Convertido",
  no_interest: "Sem interesse",
  closed: "Encerrado",
};

type Status = keyof typeof statuses;
type Lead = {
  id: string;
  contact_name: string | null;
  organization_name: string | null;
  origin: "fcc_imob";
  subscriber_kind: "individual" | "agency";
  acquired_at: string;
  channels: string[];
  suppressed: boolean;
  status: Status;
  assignee: string | null;
  assigned_to_me: boolean;
  possible_match: boolean;
};
type Detail = {
  city: string | null;
  state: string | null;
  email: string | null;
  phone: string | null;
  contact_revision: number;
  history: { kind: string; occurred_at: string }[];
};

const channelLabels: Record<string, string> = {
  email: "E-mail",
  phone: "Telefone",
  whatsapp: "WhatsApp",
};
const events: Record<string, string> = {
  "subscriber.activated.v1": "Aquisição recebida",
  "subscriber.contact_policy.changed.v1": "Preferência atualizada",
  commercial_status_updated: "Acompanhamento atualizado",
};

export const Route = createFileRoute("/_app/commercial-leads")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data, error } = await supabase.rpc("can_operate_commercial_leads");
    if (error || data !== true) throw redirect({ to: "/dashboard" });
  },
  component: CommercialLeads,
});

function CommercialLeads() {
  const partnerships = useQuery({
    queryKey: ["partner-capabilities"],
    queryFn: () => partnerRpc<{ funnel?: boolean }>("partner_capabilities"),
  });
  const [query, setQuery] = useState("");
  const [origin, setOrigin] = useState("");
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [before, setBefore] = useState<Pick<Lead, "id" | "acquired_at"> | null>(null);
  const [selected, setSelected] = useState<Lead | null>(null);
  const results = useQuery({
    queryKey: ["commercial-leads", query, origin, kind, status, before?.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_commercial_leads", {
        _query: query,
        _origin: origin,
        _kind: kind,
        _status: status,
        _before: before?.acquired_at,
        _before_id: before?.id,
      });
      if (error) throw error;
      return data as unknown as Lead[];
    },
  });
  const leads = results.data ?? [];
  const selectClass = "h-10 rounded-md border bg-background px-3 text-sm";
  const clearPage = () => {
    setBefore(null);
    setSelected(null);
  };
  return (
    <PageContainer>
      {partnerships.data?.funnel && (
        <Link
          className="inline-flex min-h-11 items-center text-sm font-semibold underline"
          to="/parcerias"
        >
          Acompanhar parcerias comerciais
        </Link>
      )}
      <PageHeader title="Leads comerciais" />
      <div className="mb-4 flex flex-wrap gap-2">
        <Input
          className="max-w-sm"
          aria-label="Buscar lead"
          placeholder="Nome ou imobiliária"
          maxLength={160}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            clearPage();
          }}
        />
        <select
          className={selectClass}
          aria-label="Origem"
          value={origin}
          onChange={(event) => {
            setOrigin(event.target.value);
            clearPage();
          }}
        >
          <option value="">Todas as origens</option>
          <option value="fcc_imob">FCC Imob</option>
        </select>
        <select
          className={selectClass}
          aria-label="Tipo de assinante"
          value={kind}
          onChange={(event) => {
            setKind(event.target.value);
            clearPage();
          }}
        >
          <option value="">Todos os tipos</option>
          <option value="individual">Corretor individual</option>
          <option value="agency">Imobiliária</option>
        </select>
        <select
          className={selectClass}
          aria-label="Status comercial"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            clearPage();
          }}
        >
          <option value="">Todos os status</option>
          {Object.entries(statuses).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {results.isPending && <p role="status">Carregando leads comerciais…</p>}
      {results.isError && <p role="alert">Não foi possível consultar os leads comerciais.</p>}
      {results.isSuccess && !leads.length && <p>Nenhum lead encontrado.</p>}
      <div className="space-y-3">
        {leads.map((lead) => (
          <Card key={lead.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="font-semibold">{lead.contact_name ?? "Contato indisponível"}</p>
              {lead.organization_name && <p className="text-sm">{lead.organization_name}</p>}
              <p className="text-sm text-muted-foreground">
                Origem: FCC Imob · {fmtDate(lead.acquired_at)} ·{" "}
                {lead.subscriber_kind === "agency" ? "Imobiliária" : "Corretor individual"}
              </p>
              <p className="text-sm">
                {statuses[lead.status]} · {lead.assignee ?? "Sem responsável"}
              </p>
              <p className="text-sm">
                {lead.suppressed
                  ? "Contato bloqueado"
                  : lead.channels.map((ch) => channelLabels[ch]).join(", ")}
              </p>
              {lead.possible_match && (
                <p className="text-sm">Possível correspondência com outro cadastro</p>
              )}
            </div>
            <Button variant="outline" onClick={() => setSelected(lead)}>
              Detalhes
            </Button>
          </Card>
        ))}
      </div>
      <div className="my-4 flex gap-2">
        {before && (
          <Button variant="outline" onClick={clearPage}>
            Primeira página
          </Button>
        )}
        {leads.length === 50 && (
          <Button
            variant="outline"
            onClick={() => {
              setSelected(null);
              setBefore(leads[49]);
            }}
          >
            Próxima página
          </Button>
        )}
      </div>
      {selected && <LeadDetail key={selected.id} lead={selected} close={() => setSelected(null)} />}
    </PageContainer>
  );
}

function LeadDetail({ lead, close }: { lead: Lead; close: () => void }) {
  const cache = useQueryClient();
  const [status, setStatus] = useState<Status>(lead.status);
  const [claim, setClaim] = useState(false);
  const details = useQuery({
    queryKey: ["commercial-lead-detail", lead.id],
    staleTime: 0,
    refetchInterval: 10_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("commercial_lead_detail", { _id: lead.id });
      if (error || !data) throw new Error("lead_unavailable");
      return data as unknown as Detail;
    },
  });
  const update = useMutation({
    mutationFn: async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const { error } = await supabase.rpc("update_commercial_lead", {
        _id: lead.id,
        _status: status,
        _claim: claim,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ["commercial-leads"] });
      void cache.invalidateQueries({ queryKey: ["commercial-lead-detail", lead.id] });
    },
  });
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">Detalhes comerciais</h2>
        <Button variant="outline" onClick={close}>
          Fechar detalhes
        </Button>
      </div>
      {details.isPending && <p role="status">Carregando detalhes…</p>}
      {details.isError && <p role="alert">Acesso aos detalhes indisponível.</p>}
      {details.isSuccess && (
        <>
          <p>{lead.contact_name ?? "Contato indisponível"}</p>
          {(details.data.city || details.data.state) && (
            <p>{[details.data.city, details.data.state].filter(Boolean).join(" · ")}</p>
          )}
          {details.data.email && <p>{details.data.email}</p>}
          {details.data.phone && <p>{details.data.phone}</p>}
          <p>Revisão da preferência {details.data.contact_revision}</p>
          <h3 className="font-medium">Histórico de recebimento</h3>
          <ul className="text-sm">
            {details.data.history.map((entry, index) => (
              <li key={index}>
                {events[entry.kind] ?? "Evento registrado"} · {fmtDate(entry.occurred_at)}
              </li>
            ))}
          </ul>
          <form
            className="flex flex-wrap items-center gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              update.mutate(event);
            }}
          >
            <select
              aria-label="Novo status comercial"
              value={status}
              onChange={(event) => setStatus(event.target.value as Status)}
            >
              {Object.entries(statuses).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            {!lead.assigned_to_me && (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={claim}
                  onChange={(event) => setClaim(event.target.checked)}
                />
                Assumir atendimento
              </label>
            )}
            <Button type="submit" disabled={update.isPending}>
              Salvar acompanhamento
            </Button>
          </form>
          {update.isSuccess && <p role="status">Acompanhamento registrado.</p>}
          {update.isError && <p role="alert">A alteração não é permitida para este registro.</p>}
        </>
      )}
    </Card>
  );
}
