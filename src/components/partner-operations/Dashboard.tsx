import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { partnerProducts } from "@/lib/partner-operations/labels";
import { partnerRpc } from "@/lib/partner-operations/operator";

const acquisition = {
  eligible: "Assinantes elegíveis captados",
  potential: "Potenciais parceiros ainda nessa etapa",
  contact_attempts: "Tentativas de contato registradas",
  average_first_attempt_days: "Tempo médio até a primeira tentativa (dias)",
  effective_contacts: "Contatos efetivos registrados",
  services_started: "Atendimentos iniciados",
  services_completed: "Atendimentos concluídos",
  average_completed_service_hours: "Tempo médio até a conclusão de atendimento (horas)",
  overdue_followups: "Próximas ações vencidas agora",
  meetings_scheduled: "Reuniões agendadas",
  meetings_held: "Reuniões realizadas",
  approved: "Parceiros aprovados na coorte",
  average_conversion_days: "Tempo médio de conversão (dias)",
};
const activity = {
  active_partners: "Parceiros ativos",
  referring_partners: "Parceiros com indicações no período",
  active_without_referrals: "Parceiros ativos sem indicação no período",
  partners_with_open_cases: "Parceiros com oportunidades em andamento",
  partners_with_disbursement: "Parceiros com desembolso no período",
  referral_count: "Indicações canônicas no período",
};
const volumes = {
  requested_credit: "Crédito solicitado",
  approved_credit: "Crédito aprovado",
  contracted_credit: "Crédito contratado",
  disbursed_credit: "Crédito desembolsado",
};
const financial = {
  revenue_recognized: "Receita reconhecida com evidência",
  revenue_received: "Receita efetivamente recebida",
  revenue_reversed: "Receita estornada",
  gross_calculated: "Receita bruta no cálculo reconhecido",
  deductions_calculated: "Deduções no cálculo reconhecido",
  net_calculated: "Receita líquida no cálculo reconhecido",
  estimated: "Comissões estimadas",
  recognized: "Comissões reconhecidas",
  paid: "Comissões pagas",
  adjustments: "Ajustes de comissões",
  retained_calculated: "Receita retida no cálculo reconhecido",
};
type Metric = string | number | null;
type Data = Record<
  keyof typeof acquisition | keyof typeof activity | keyof typeof volumes,
  Metric
> & {
  finance: Record<keyof typeof financial, Metric> | null;
};
const real = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const today = new Date().toISOString().slice(0, 10);
const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

function Metrics<Key extends string>({
  labels,
  values,
  money = false,
}: {
  labels: Record<Key, string>;
  values: NoInfer<Record<Key, Metric>>;
  money?: boolean;
}) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {(Object.keys(labels) as Key[]).map((key) => (
        <div key={key} className="rounded-lg border bg-card p-3">
          <dt className="text-sm text-muted-foreground">{labels[key]}</dt>
          <dd className="text-lg font-semibold">
            {values[key] == null ? "—" : money ? real.format(Number(values[key])) : values[key]}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function PartnerDashboard() {
  const [filters, setFilters] = useState<Record<string, string | null>>({
    p_from: today.slice(0, 8) + "01",
    p_to: tomorrow,
  });
  const result = useQuery({
    queryKey: ["partner-dashboard", filters],
    queryFn: () => partnerRpc<Data>("partner_dashboard", filters),
  });
  const exportable = result.data && [
    ...Object.entries(acquisition).map(([key, label]) => [
      label,
      result.data[key as keyof typeof acquisition],
    ]),
    ...Object.entries(activity).map(([key, label]) => [
      label,
      result.data[key as keyof typeof activity],
    ]),
    ...Object.entries(volumes).map(([key, label]) => [
      label,
      result.data[key as keyof typeof volumes],
    ]),
    ...Object.entries(financial).flatMap(([key, label]) =>
      result.data.finance ? [[label, result.data.finance[key as keyof typeof financial]]] : [],
    ),
  ];
  function download() {
    if (!exportable) return;
    const lines = [
      ["Indicador", "Valor", "Início UTC", "Fim exclusivo UTC"],
      ...exportable.map(([label, value]) => [label, value, filters.p_from, filters.p_to]),
    ].map((row) => row.join(";"));
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" }),
    );
    link.download = "indicadores-parcerias.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }
  const data = result.data;
  return (
    <div className="space-y-5">
      <form
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault();
          const values = Object.fromEntries(
            [...new FormData(event.currentTarget)].map(([key, value]) => [
              key,
              String(value).trim() || null,
            ]),
          );
          setFilters(values);
        }}
      >
        <Label className="grid gap-1">
          Início do período
          <Input name="p_from" type="date" required defaultValue={filters.p_from ?? ""} />
        </Label>
        <Label className="grid gap-1">
          Fim do período, exclusivo
          <Input name="p_to" type="date" required defaultValue={filters.p_to ?? ""} />
        </Label>
        <Label className="grid gap-1">
          Organização
          <Input name="p_org" />
        </Label>
        <Label className="grid gap-1">
          Parceiro
          <Input name="p_partner" />
        </Label>
        <Label className="grid gap-1">
          Responsável
          <Input name="p_responsible" />
        </Label>
        <Label className="grid gap-1">
          Produto
          <select className="min-h-10 rounded-md border bg-background" name="p_product">
            <option value="">Todos</option>
            {Object.entries(partnerProducts).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Label>
        <Label className="grid gap-1">
          Origem
          <select className="min-h-10 rounded-md border bg-background" name="p_origin">
            <option value="">Todas</option>
            <option value="partner_portal">Portal do parceiro</option>
            <option value="fcc_imob">FCC Imob</option>
          </select>
        </Label>
        <Label className="grid gap-1">
          Situação
          <select className="min-h-10 rounded-md border bg-background" name="p_stage">
            <option value="">Todas</option>
            <option value="potential">Potencial parceiro</option>
            <option value="contacted">Contato iniciado</option>
            <option value="interested">Interesse demonstrado</option>
            <option value="qualifying">Em qualificação</option>
            <option value="documents_pending">Documentação pendente</option>
            <option value="review">Em aprovação</option>
            <option value="active">Ativa</option>
            <option value="suspended">Suspensa</option>
            <option value="ended">Encerrada</option>
            <option value="lost">Perdida</option>
          </select>
        </Label>
        <Button type="submit">Aplicar filtros</Button>
      </form>
      {result.isPending && <p role="status">Carregando indicadores…</p>}
      {result.isError && (
        <p role="alert">
          Não foi possível consultar os indicadores. Confira o período e os identificadores.
        </p>
      )}
      {data && (
        <>
          <div className="flex flex-wrap justify-between gap-2">
            <h2 className="font-semibold">Aquisição de parceiros</h2>
            <Button type="button" variant="outline" onClick={download}>
              Exportar indicadores
            </Button>
          </div>
          <p className="text-sm">
            Conversão da coorte:{" "}
            {Number(data.eligible) > 0
              ? new Intl.NumberFormat("pt-BR", {
                  style: "percent",
                  maximumFractionDigits: 1,
                }).format(Number(data.approved) / Number(data.eligible))
              : "—"}
            . A coorte reúne assinantes captados no período. O numerador conta aprovações anteriores
            ao fim do período.
          </p>
          <Metrics labels={acquisition} values={data} />
          <h2 className="font-semibold">Atividade comercial</h2>
          <Metrics labels={activity} values={data} />
          <h2 className="font-semibold">Volume de crédito</h2>
          <Metrics labels={volumes} values={data} money />
          {data.finance && (
            <>
              <h2 className="font-semibold">Receitas e repasses</h2>
              <Metrics labels={financial} values={data.finance} money />
            </>
          )}
        </>
      )}
    </div>
  );
}
