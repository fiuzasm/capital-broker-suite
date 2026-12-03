import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtDate } from "@/lib/format";
import {
  partnerCommissionStatus,
  partnerOpportunityStatus,
  partnerProducts,
} from "@/lib/partner-operations/labels";
import { partnerError, partnerRpc } from "@/lib/partner-operations/operator";
import { ActionForm, choices, evidence, evidenceKey, type Command, type Field } from "./ActionForm";

type Item = {
  id: string;
  case_reference: string;
  product: keyof typeof partnerProducts;
  origin: string;
  display_name: string;
  state: keyof typeof partnerOpportunityStatus;
  conflicts: number;
  assigned_to: string | null;
  requested_amount: string;
  created_at: string;
  last_activity: string;
  origin_subject: string;
};
type Finance = {
  beneficiaries: { id: string; name: string; agreement_reference: string }[];
  rules: {
    id: string;
    agreement_reference: string;
    version: number;
    approved_at?: string;
    revoked_at?: string;
  }[];
  templates: {
    product: keyof typeof partnerProducts;
    name: string;
    min_gross_pct: number;
    max_gross_pct: number;
    deduction_pct: number;
    partner_pct: number;
  }[];
  entitlements: { beneficiary_id: string; allocation_bps: number }[];
  commissions: {
    id: string;
    beneficiary_id: string;
    state: keyof typeof partnerCommissionStatus;
    calculated_amount: string;
    snapshot: Record<string, unknown>;
    entries:
      | { id: number; action: string; amount: string; evidence: string; recorded_at: string }[]
      | null;
  }[];
  closings: { period: string; closed_at: string }[];
};
type Operations = {
  total: number;
  items: Item[];
  finance: Finance | null;
  claims: { id: string; claimant: string; decision: string | null }[];
  event_history: {
    id: string;
    event: keyof typeof partnerOpportunityStatus;
    occurred_at: string;
    amount?: string;
    evidence?: string;
  }[];
};

const amount = { name: "amount", label: "Valor monetário (R$)" };
const ruleId = { name: "rule_id", label: "Versão da regra", required: true };
const beneficiary = { name: "beneficiary", label: "Beneficiário autorizado", required: true };
const subject = { name: "subject", label: "Identificador do usuário na FCC Imob", required: true };
const reference = { name: "agreement_reference", label: "Referência do acordo", required: true };
const format = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

const selection = (name: string, label: string, values: Record<string, string>): Field => ({
  name,
  label,
  required: true,
  choices: choices(values),
});
const idOption = (id: string, label: string): Field => ({ name: id, label, required: true });

function financeCommands(finance: Finance) {
  const rule = {
    ...ruleId,
    choices: finance.rules.map((row) => ({
      value: row.id,
      label: `${row.agreement_reference} · Versão ${row.version}${row.revoked_at ? " · Revogada" : row.approved_at ? " · Aprovada" : " · Rascunho"}`,
    })),
  };
  return {
    draft_rule: {
      label: "Criar versão de regra",
      sensitive: true,
      fields: [
        reference,
        selection("product", "Produto", partnerProducts),
        { name: "organization", label: "Identificador da organização, se aplicável" },
        {
          name: "beneficiary_id",
          label: "Beneficiário específico",
          choices: finance.beneficiaries.map((row) => ({ value: row.id, label: row.name })),
        },
        { name: "valid_from", label: "Vigência inicial", type: "datetime-local", required: true },
        { name: "valid_until", label: "Vigência final", type: "datetime-local", required: true },
        selection("basis", "Base da receita bruta", {
          credit: "Percentual do crédito",
          received: "Receita recebida",
          fixed: "Valor fixo",
        }),
        { name: "gross_pct", label: "Receita bruta sobre o crédito (%)" },
        { name: "fixed_gross", label: "Receita bruta fixa (R$)" },
        { name: "deduction_pct", label: "Dedução percentual (%)", required: true },
        { name: "fixed_deduction", label: "Dedução fixa (R$)" },
        { name: "partner_pct", label: "Repasse sobre a receita líquida (%)", required: true },
        { name: "minimum_credit", label: "Limite inferior da faixa (R$)" },
        { name: "maximum_credit", label: "Limite superior da faixa (R$)" },
        selection("recognition_event", "Evento necessário", {
          revenue_recognized: "Receita reconhecida",
          revenue_received: "Receita recebida",
        }),
        selection("rounding", "Arredondamento", {
          half_up: "Meio centavo para cima",
          floor: "Para baixo",
          half_even: "Meio centavo para o centavo par",
        }),
        selection("reversal_policy", "Estorno", {
          manual: "Valor autorizado",
          proportional: "Proporcional à receita estornada",
        }),
        { name: "terms", label: "Condições e documentação", required: true },
      ],
    },
    approve_rule: { label: "Aprovar versão", sensitive: true, fields: [rule, evidence] },
    revoke_rule: { label: "Revogar versão", sensitive: true, fields: [rule, evidence] },
    beneficiary: {
      label: "Cadastrar beneficiário",
      sensitive: true,
      fields: [
        evidence,
        idOption("name", "Identificação do beneficiário"),
        { name: "partner_id", label: "Identificador do parceiro, se aplicável" },
      ],
    },
    beneficiary_access: {
      label: "Autorizar acesso a extrato",
      sensitive: true,
      fields: [
        evidence,
        {
          ...beneficiary,
          choices: finance.beneficiaries.map((row) => ({ value: row.id, label: row.name })),
        },
        subject,
        selection("active", "Autorizado", { true: "Sim", false: "Não" }),
      ],
    },
    close_period: {
      label: "Fechar período",
      sensitive: true,
      fields: [
        evidence,
        {
          name: "period",
          label: "Primeiro dia do mês de referência",
          required: true,
          type: "date",
        },
      ],
    },
  } satisfies Record<string, Command>;
}

function operationCommands(data: Operations) {
  const commands: Record<string, Command> = {
    assign: {
      label: "Designar responsável pelo atendimento",
      sensitive: true,
      fields: [evidence, idOption("user_id", "Identificador do responsável interno")],
    },
  };
  if (data.claims.some((claim) => !claim.decision))
    commands.resolve_claim = {
      label: "Revisar conflito de indicação",
      sensitive: true,
      fields: [
        evidence,
        {
          name: "claim_id",
          required: true,
          label: "Solicitante da atribuição",
          choices: data.claims
            .filter((claim) => !claim.decision)
            .map((claim) => ({ value: claim.id, label: claim.claimant })),
        },
        selection("decision", "Resultado", {
          confirmed: "Reivindicação confirmada",
          denied: "Reivindicação recusada",
          duplicate: "Indicação duplicada",
        }),
      ],
    };
  if (!data.finance) return commands;
  const finance = data.finance;
  commands.reconcile_legacy = {
    label: "Vincular registro legado",
    sensitive: true,
    fields: [idOption("legacy_lead", "Identificador do atendimento legado"), evidence],
  };
  commands.clear_legacy = {
    label: "Registrar conferência com as comissões legadas",
    sensitive: true,
    fields: [evidence],
  };
  commands.economic = {
    label: "Registrar evento econômico com evidência",
    sensitive: true,
    fields: [
      selection(
        "event",
        "Evento",
        Object.fromEntries(
          Object.entries(partnerOpportunityStatus).filter(([key]) => key !== "requested"),
        ),
      ),
      { ...amount, required: true },
      evidenceKey,
      evidence,
      {
        name: "occurred_at",
        label: "Data e hora do evento",
        type: "datetime-local",
        required: true,
      },
    ],
  };
  const benefit = {
    ...beneficiary,
    choices: finance.beneficiaries.map((row) => ({ value: row.id, label: row.name })),
  };
  const rule = {
    ...ruleId,
    choices: finance.rules.map((row) => ({
      value: row.id,
      label: `${row.agreement_reference} · Versão ${row.version}`,
    })),
  };
  commands.entitlement = {
    label: "Atribuir direito econômico",
    sensitive: true,
    fields: [
      benefit,
      evidence,
      idOption("allocation_bps", "Participação em pontos-base (100% = 10000)"),
    ],
  };
  for (const item of choices({
    estimate: "Estimar comissão",
    recognize: "Reconhecer comissão",
    await_payment: "Aguardar condição de pagamento",
    payable: "Liberar para pagamento",
    payment_review: "Enviar para conferência",
    payment: "Confirmar pagamento realizado",
    dispute: "Registrar contestação",
    cancel: "Cancelar comissão",
    reverse: "Estornar comissão",
  })) {
    const fields: Field[] = [benefit, evidenceKey, evidence];
    if (item.value === "estimate" || item.value === "recognize") fields.push(rule);
    if (item.value === "reverse") fields.push(amount);
    commands[item.value] = { label: item.label, sensitive: true, fields };
  }
  return commands;
}

export function PartnerOperations({ mfa }: { mfa: boolean }) {
  const [search, setSearch] = useState("");
  const [typedSearch, setTypedSearch] = useState("");
  const [queue, setQueue] = useState("");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const page = useQuery({
    queryKey: ["partner-ops", search, queue, offset],
    queryFn: () =>
      partnerRpc<Operations>("partner_operations_read", {
        p_queue: queue || null,
        p_search: search,
        p_offset: offset,
      }),
  });
  const detail = useQuery({
    queryKey: ["partner-op", selected],
    enabled: !!selected,
    queryFn: () => partnerRpc<Operations>("partner_operations_read", { p_opportunity: selected }),
  });
  const info = detail.data;
  const item = info?.items[0];
  const refresh = async () => {
    await Promise.all([page.refetch(), selected ? detail.refetch() : null]);
  };
  const finance = page.data?.finance;
  return (
    <div className="space-y-4">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(typedSearch);
          setOffset(0);
        }}
      >
        <Input
          aria-label="Pesquisar oportunidades"
          className="max-w-xs"
          value={typedSearch}
          onChange={(event) => setTypedSearch(event.target.value)}
          placeholder="Parceiro ou referência"
        />
        <select
          aria-label="Fila de oportunidades"
          value={queue}
          className="rounded-md border bg-background px-2"
          onChange={(event) => {
            setQueue(event.target.value);
            setOffset(0);
          }}
        >
          <option value="">Todas as oportunidades</option>
          <option value="open">Em atendimento</option>
          <option value="stalled">Sem evento econômico há mais de 14 dias</option>
          <option value="conflicts">Conflitos de atribuição</option>
        </select>
        <Button type="submit">Pesquisar</Button>
      </form>
      {page.isPending && <p role="status">Carregando oportunidades…</p>}
      {page.isError && <p role="alert">Não foi possível consultar as oportunidades.</p>}
      {page.data?.items.length === 0 && (
        <p className="text-sm">Nenhuma oportunidade nesse filtro.</p>
      )}
      <ul className="divide-y">
        {page.data?.items.map((row) => (
          <li
            key={row.id}
            className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
          >
            <button
              type="button"
              className="text-left underline"
              onClick={() => setSelected(row.id)}
            >
              {row.display_name} · {partnerProducts[row.product]}
            </button>
            <span>
              {partnerOpportunityStatus[row.state]} · {format.format(Number(row.requested_amount))}
            </span>
            {row.last_activity && <span>Último evento {fmtDate(row.last_activity)}</span>}
            {row.conflicts > 0 && <span role="status">{row.conflicts} conflito(s) a revisar</span>}
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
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
      {info && item && (
        <section className="space-y-3" aria-label="Oportunidade selecionada">
          <h2 className="font-semibold">
            {item.display_name} · {partnerProducts[item.product]}
          </h2>
          <p className="break-all text-sm">
            Referência {item.case_reference} · Indicador {item.origin_subject}
          </p>
          <p className="break-all text-sm">Atendimento {item.assigned_to ?? "Sem responsável"}</p>
          <ul className="divide-y">
            {info.event_history.map((event) => (
              <li key={event.id} className="py-2 text-sm">
                {fmtDate(event.occurred_at)} · {partnerOpportunityStatus[event.event]}
                {event.amount && ` · ${format.format(Number(event.amount))}`}
                {event.evidence && <p>{event.evidence}</p>}
              </li>
            ))}
          </ul>
          {info.claims.length > 0 && (
            <ul className="divide-y">
              {info.claims.map((claim) => (
                <li key={claim.id} className="py-2 text-sm">
                  {claim.claimant} ·{" "}
                  {claim.decision
                    ? ({ confirmed: "Confirmada", denied: "Recusada", duplicate: "Duplicada" }[
                        claim.decision
                      ] ?? "Revisada")
                    : "A revisar"}
                </li>
              ))}
            </ul>
          )}
          <ActionForm
            key={item.id}
            label="Operar oportunidade"
            mfa={mfa}
            commands={operationCommands(info)}
            onSubmit={async (action, data) => {
              if (action === "reconcile_legacy") {
                await partnerRpc("partner_reconcile_legacy", {
                  p_opportunity: item.id,
                  p_legacy: data.legacy_lead,
                  p_evidence: data.evidence,
                });
              } else if (
                ["assign", "resolve_claim", "economic", "entitlement", "clear_legacy"].includes(
                  action,
                )
              ) {
                await partnerRpc("partner_operation_action", {
                  p_opportunity: item.id,
                  p_action: action,
                  p_data: data,
                });
              } else {
                await partnerRpc("partner_commission_action", {
                  p_opportunity: item.id,
                  p_beneficiary: data.beneficiary,
                  p_action: action,
                  p_data: data,
                });
              }
              await refresh();
            }}
          />
          {info.finance?.commissions.map((commission) => (
            <details key={commission.id} className="rounded-md border p-3 text-sm">
              <summary>
                {partnerCommissionStatus[commission.state]} ·{" "}
                {format.format(Number(commission.calculated_amount))}
              </summary>
              <ul className="mt-2 divide-y">
                {commission.entries?.map((entry) => (
                  <li className="py-2" key={entry.id}>
                    {fmtDate(entry.recorded_at)} · {format.format(Number(entry.amount))} ·{" "}
                    {entry.evidence}
                  </li>
                ))}
              </ul>
              {mfa && commission.entries?.some((entry) => entry.action === "payment") && (
                <AttachReceipt commission={commission.id} />
              )}
            </details>
          ))}
        </section>
      )}
      {finance && (
        <section className="space-y-3" aria-label="Acordos e fechamento">
          <h2 className="font-semibold">Acordos comerciais e fechamento</h2>
          <ul>
            {finance.templates.map((template) => (
              <li key={template.product} className="text-sm">
                {partnerProducts[template.product]} · {template.name} em rascunho · Receita{" "}
                {template.min_gross_pct}% a {template.max_gross_pct}% · Dedução{" "}
                {template.deduction_pct}% · Repasse {template.partner_pct}%
              </li>
            ))}
          </ul>
          <ActionForm
            label="Operações financeiras"
            mfa={mfa}
            commands={financeCommands(finance)}
            onSubmit={async (action, data) => {
              if (action.endsWith("_rule")) {
                await partnerRpc("partner_rule_action", {
                  p_action: action.replace("_rule", ""),
                  p_id: data.rule_id ?? null,
                  p_data: data,
                });
              } else if (action === "close_period") {
                await partnerRpc("partner_close_period", {
                  p_period: data.period,
                  p_evidence: data.evidence,
                });
              } else {
                await partnerRpc("partner_operation_action", {
                  p_opportunity: null,
                  p_action: action,
                  p_data: data,
                });
              }
              await refresh();
            }}
          />
        </section>
      )}
    </div>
  );
}

function AttachReceipt({ commission }: { commission: string }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  async function attach(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const document = new FormData(form).get("document");
    if (
      !(document instanceof File) ||
      document.type !== "application/pdf" ||
      document.size > 524288 ||
      document.size < 8
    ) {
      setResult("Selecione um PDF de até 512 KB.");
      return;
    }
    if (
      !window.confirm("Disponibilizar o comprovante aos usuários autorizados deste beneficiário?")
    )
      return;
    setBusy(true);
    setResult("");
    try {
      const bytes = new Uint8Array(await document.arrayBuffer());
      const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
      await partnerRpc("partner_payment_receipt_attach", { p_commission: commission, p_file: hex });
      form.reset();
      setResult("Comprovante registrado.");
    } catch (error) {
      setResult(partnerError(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form method="post" className="mt-4 space-y-2" onSubmit={(event) => void attach(event)}>
      <label className="grid gap-2">
        Comprovante do pagamento (PDF, até 512 KB)
        <Input name="document" type="file" accept="application/pdf" required />
      </label>
      <Button variant="outline" disabled={busy}>
        Disponibilizar comprovante
      </Button>
      {result && <p role="status">{result}</p>}
    </form>
  );
}
