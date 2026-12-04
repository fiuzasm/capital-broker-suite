import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtDate } from "@/lib/format";
import { partnerProducts } from "@/lib/partner-operations/labels";
import { partnerRpc } from "@/lib/partner-operations/operator";
import { ActionForm, choices, type Choice, type Command } from "./ActionForm";

const stageLabels = {
  potential: "Potencial parceiro",
  contacted: "Contato iniciado",
  interested: "Interesse demonstrado",
  qualifying: "Em qualificação",
  documents_pending: "Documentação pendente",
  review: "Em aprovação",
  active: "Parceiro ativo",
  suspended: "Parceiro suspenso",
  ended: "Parceria encerrada",
  lost: "Oportunidade perdida",
};
type Stage = keyof typeof stageLabels;
const transitions: Record<Stage, Stage[]> = {
  potential: ["contacted", "lost", "ended"],
  contacted: ["interested", "lost", "ended"],
  interested: ["qualifying", "lost", "ended"],
  qualifying: ["documents_pending", "review", "lost", "ended"],
  documents_pending: ["qualifying", "review", "lost", "ended"],
  review: ["documents_pending", "lost", "ended"],
  active: ["suspended", "ended"],
  suspended: ["active", "ended"],
  ended: [],
  lost: ["potential"],
};
const priority: Record<string, string> = {
  return_due: "Retorno vencido",
  inactive_followup: "Sem acompanhamento recente",
  interest: "Interesse registrado",
  review: "Em aprovação",
  recent_referral: "Indicação nos últimos 30 dias",
  open_cases: "Oportunidades em andamento",
  converted_case: "Operação desembolsada",
};
const notes = { name: "note", label: "Registro, evidência ou justificativa", required: true };
const time = { name: "due", label: "Data e hora", type: "datetime-local", required: true } as const;
const yesNo = choices({ true: "Sim", false: "Não" });
const channelLabels: Record<string, string> = {
  phone: "Ligação",
  email: "E-mail",
  whatsapp: "WhatsApp",
};

type FunnelRow = {
  id: string;
  organization_name: string | null;
  acquired_at: string;
  stage: Stage;
  suppressed: boolean;
  next_action: string | null;
  next_at: string | null;
  partner_id: string | null;
  possible_match: boolean;
  organization_id: string;
  responsible: string | null;
  email: string | null;
  phone: string | null;
  revision: number;
  reasons: string[];
  service_in_progress: boolean;
  channels: string[];
  source_channels: string[];
  recent_referrals: number | null;
  last_referral: string | null;
};
type FunnelData = {
  items: FunnelRow[];
  total: number;
  operators: { id: string; name: string }[];
  history: { id: number; action: string; stage: Stage; note: string; occurred_at: string }[];
};

function actions(row: FunnelRow, operators: Choice[]) {
  const result: Record<string, Command> = {
    assign: {
      label: "Distribuir responsável",
      sensitive: true,
      fields: [
        notes,
        { name: "responsible", label: "Responsável", required: true, choices: operators },
      ],
    },
    stage: {
      label: "Alterar situação",
      sensitive: true,
      fields: [
        notes,
        {
          name: "stage",
          label: "Próxima situação",
          required: true,
          choices: transitions[row.stage].map((value) => ({ value, label: stageLabels[value] })),
        },
      ],
    },
    meeting_scheduled: { label: "Agendar reunião", fields: [notes, time] },
    meeting_held: { label: "Registrar reunião realizada", fields: [notes] },
    objection: { label: "Registrar objeção", fields: [notes] },
    next_action: { label: "Definir próxima ação", fields: [notes, time] },
    note: { label: "Adicionar anotação", fields: [notes] },
    document: { label: "Registrar documentação", fields: [notes] },
    preference: {
      label: "Registrar preferência de contato",
      fields: [
        notes,
        {
          name: "channels",
          label: "Canais preferidos",
          multiple: true,
          choices: row.source_channels.map((value) => ({
            value,
            label: channelLabels[value] ?? value,
          })),
        },
      ],
    },
    suppress: {
      label: "Registrar oposição ou supressão",
      sensitive: true,
      fields: [
        notes,
        { name: "suppressed", label: "Suprimir contato", required: true, choices: yesNo },
      ],
    },
  };
  if (!transitions[row.stage].length) delete result.stage;
  if (!row.suppressed && row.channels.length) {
    result.attempt = {
      label: "Registrar tentativa de contato",
      fields: [
        notes,
        {
          name: "channel",
          label: "Canal autorizado",
          required: true,
          choices: row.channels.map((value) => ({ value, label: channelLabels[value] ?? value })),
        },
      ],
    };
    result.contact_effective = { ...result.attempt, label: "Registrar contato efetivo" };
  }
  if (row.service_in_progress) {
    result.service_end = { label: "Concluir atendimento", fields: [notes] };
  } else if (!["ended", "lost", "suspended"].includes(row.stage)) {
    result.service_start = { label: "Iniciar atendimento", fields: [notes] };
  }
  if (row.stage === "review")
    result.approve = {
      label: "Aprovar parceria",
      sensitive: true,
      fields: [
        notes,
        { name: "display_name", label: "Identificação comercial", required: true },
        {
          name: "partner_type",
          label: "Tipo de parceiro",
          required: true,
          choices: choices({ agency: "Imobiliária", broker: "Corretor", other: "Outro" }),
        },
        {
          name: "legal_type",
          label: "Natureza jurídica",
          required: true,
          choices: choices({ individual: "Pessoa física", company: "Pessoa jurídica" }),
        },
        {
          name: "products",
          label: "Produtos autorizados",
          required: true,
          multiple: true,
          choices: choices(partnerProducts),
        },
      ],
    };
  if (row.partner_id && ["active", "suspended"].includes(row.stage))
    result.access = {
      label: "Conceder ou revogar acesso externo",
      sensitive: true,
      fields: [
        notes,
        { name: "subject", label: "Identificador do usuário na FCC Imob", required: true },
        { name: "refer", label: "Encaminhar indicações", choices: yesNo, required: true },
        { name: "read", label: "Consultar indicações", choices: yesNo, required: true },
        {
          name: "statement",
          label: "Consultar extrato autorizado",
          choices: yesNo,
          required: true,
        },
      ],
    };
  return result;
}

export function PartnerFunnel({ mfa }: { mfa: boolean }) {
  const [typedSearch, setTypedSearch] = useState("");
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("");
  const [responsible, setResponsible] = useState("");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const page = useQuery({
    queryKey: ["partner-funnel", search, stage, responsible, offset],
    queryFn: () =>
      partnerRpc<FunnelData>("partner_funnel_read", {
        p_search: search || null,
        p_stage: stage || null,
        p_offset: offset,
        p_responsible: responsible || null,
      }),
  });
  const detail = useQuery({
    queryKey: ["partner-funnel-detail", selected],
    enabled: !!selected,
    queryFn: () => partnerRpc<FunnelData>("partner_funnel_read", { p_lead: selected }),
  });
  const lead = detail.data?.items[0];
  const operators = page.data?.operators ?? [];
  return (
    <div className="space-y-5">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(typedSearch);
          setOffset(0);
        }}
      >
        <Input
          aria-label="Pesquisar assinante"
          className="max-w-xs"
          value={typedSearch}
          onChange={(event) => setTypedSearch(event.target.value)}
          placeholder="Organização ou referência"
        />
        <select
          aria-label="Situação ou fila comercial"
          className="rounded-md border bg-background px-2"
          value={stage}
          onChange={(event) => {
            setStage(event.target.value);
            setOffset(0);
          }}
        >
          <option value="">Todas as situações</option>
          <optgroup label="Filas de acompanhamento">
            <option value="unapproached">Potenciais parceiros sem abordagem</option>
            <option value="return_pending">Retornos pendentes</option>
            <option value="due">Próximas ações vencidas</option>
            <option value="meeting_pending">Reuniões agendadas pendentes</option>
            <option value="meeting_held">Reuniões realizadas</option>
            <option value="without_referrals">Parceiros ativos sem indicações</option>
          </optgroup>
          {choices(stageLabels).map((value) => (
            <option key={value.value} value={value.value}>
              {value.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Responsável comercial"
          className="rounded-md border bg-background px-2"
          value={responsible}
          onChange={(event) => {
            setResponsible(event.target.value);
            setOffset(0);
          }}
        >
          <option value="">Todos os responsáveis</option>
          {operators.map((operator) => (
            <option key={operator.id} value={operator.id}>
              {operator.name}
            </option>
          ))}
        </select>
        <Button type="submit">Pesquisar</Button>
      </form>
      {page.isPending && <p role="status">Carregando assinantes elegíveis…</p>}
      {page.isError && <p role="alert">Não foi possível consultar o funil.</p>}
      {page.data && (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                {["Organização", "Situação", "Próxima ação", "Prioridade", "Responsável"].map(
                  (label) => (
                    <th className="p-3" key={label}>
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {page.data.items.map((item) => (
                <tr key={item.id} className="border-t">
                  <td className="p-3">
                    <button
                      type="button"
                      className="text-left underline"
                      onClick={() => setSelected(item.id)}
                    >
                      {item.organization_name ?? "Organização com contato restrito"}
                    </button>
                  </td>
                  <td className="p-3">{stageLabels[item.stage]}</td>
                  <td className="p-3">
                    {item.next_action ?? "Definir atendimento"}
                    {item.next_at && <p>{fmtDate(item.next_at)}</p>}
                  </td>
                  <td className="p-3">
                    {item.suppressed
                      ? "Contato suprimido"
                      : item.reasons.map((reason) => priority[reason]).join(" · ") || "—"}
                  </td>
                  <td className="p-3">
                    {operators.find((operator) => operator.id === item.responsible)?.name ??
                      "Sem responsável"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!page.data.items.length && <p className="p-3 text-sm">Nenhum assinante encontrado.</p>}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={!offset}
          onClick={() => setOffset((value) => value - 25)}
        >
          Anterior
        </Button>
        <Button
          variant="outline"
          disabled={offset + 25 >= (page.data?.total ?? 0)}
          onClick={() => setOffset((value) => value + 25)}
        >
          Próxima
        </Button>
      </div>
      {detail.isError && <p role="alert">Não foi possível abrir o acompanhamento.</p>}
      {lead && (
        <section className="space-y-3" aria-label="Acompanhamento comercial">
          <h2 className="font-semibold">
            {lead.organization_name ?? "Acompanhamento da organização"}
          </h2>
          <p className="break-all text-sm">
            Organização {lead.organization_id}
            {lead.partner_id && ` · Parceiro ${lead.partner_id}`}
          </p>
          <p className="text-sm">
            {lead.suppressed
              ? "Contato suprimido"
              : [lead.email, lead.phone].filter(Boolean).join(" · ") || "Sem canais disponíveis"}
          </p>
          {lead.last_referral && (
            <p className="text-sm">
              Última indicação em {fmtDate(lead.last_referral)} · {lead.recent_referrals ?? 0}{" "}
              indicações nos últimos 30 dias
            </p>
          )}
          {lead.possible_match && (
            <p role="status" className="text-sm">
              Possível cadastro duplicado. Revise a origem antes de aprovar.
            </p>
          )}
          <ActionForm
            key={lead.id}
            label="Acompanhamento"
            commands={actions(
              lead,
              operators.map((item) => ({ value: item.id, label: item.name })),
            )}
            mfa={mfa}
            onSubmit={async (action, data) => {
              await partnerRpc("partner_funnel_action", {
                p_lead: lead.id,
                p_revision: lead.revision,
                p_action: action,
                p_data: data,
              });
              await Promise.all([page.refetch(), detail.refetch()]);
            }}
          />
          <ul className="divide-y">
            {detail.data?.history.map((item) => (
              <li key={item.id} className="py-2 text-sm">
                <span>
                  {fmtDate(item.occurred_at)} · {stageLabels[item.stage]}
                </span>
                <p>{item.note}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
