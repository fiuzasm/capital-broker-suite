import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { partnerRpc } from "@/lib/partner-operations/operator";
import { partnerProducts } from "@/lib/partner-operations/labels";

const featureLabels: Record<string, string> = {
  interface_enabled: "Interface de captação",
  notifications_enabled: "Avisos internos de captação",
  funnel: "Funil",
  opportunities: "Oportunidades",
  projections: "Projeções",
  commissions: "Comissões",
  statements: "Extratos e comprovantes",
};

type Version = {
  product: keyof typeof partnerProducts;
  version: number;
  status: string;
  valid_from: string;
  valid_until: string;
  organization?: string | null;
  institution?: string | null;
};

type Status = {
  features: Record<string, boolean>;
  operators: { id: string; commercial: boolean; financial: boolean }[];
  partners: {
    organization: string;
    environment: string;
    stage: string;
    products: (keyof typeof partnerProducts)[];
    referral_grants: number;
    projection_grants: number;
    statement_grants: number;
  }[];
  credit_parameters: Version[];
  financial_rules: Version[];
  financial_templates: number;
  pending_attribution: number;
  pending_payments: number;
};

function Versions({ rows }: { rows: Version[] }) {
  return rows.length ? (
    <ul className="space-y-1">
      {rows.map((row) => (
        <li key={JSON.stringify(row)} className="break-words">
          {partnerProducts[row.product] ?? row.product} · v{row.version} · {row.status} ·{" "}
          {new Date(row.valid_from).toISOString()} a {new Date(row.valid_until).toISOString()}
          {row.organization && <> · Organização {row.organization}</>}
          {row.institution && <> · Instituição {row.institution}</>}
        </li>
      ))}
    </ul>
  ) : (
    <p>Nenhuma versão cadastrada.</p>
  );
}

export function LaunchStatus({ userId }: { userId: string }) {
  const status = useQuery({
    queryKey: ["commercial-launch-status", userId],
    queryFn: () => partnerRpc<Status>("commercial_launch_status"),
    retry: false,
    gcTime: 0,
  });

  return (
    <Card className="my-4 space-y-3 p-4 text-sm">
      <h2 className="font-semibold">Controles comerciais da Capital</h2>
      {status.isPending && <p role="status">Consultando configuração…</p>}
      {status.isError && (
        <p role="alert">A consulta exige sessão administrativa com MFA e serviço disponível.</p>
      )}
      {status.data && (
        <>
          <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(status.data.features).map(([feature, enabled]) => (
              <div key={feature}>
                <dt>{featureLabels[feature] ?? feature}</dt>
                <dd className="text-muted-foreground">{enabled ? "Habilitado" : "Suspenso"}</dd>
              </div>
            ))}
          </dl>
          <h3 className="font-semibold">Operadores cadastrados</h3>
          {status.data.operators.length ? (
            <ul>
              {status.data.operators.map((operator) => (
                <li key={operator.id} className="break-words">
                  <code>{operator.id}</code> · Comercial{" "}
                  {operator.commercial ? "autorizado" : "indisponível"} · Financeiro{" "}
                  {operator.financial ? "cadastrado" : "sem cadastro"}
                </li>
              ))}
            </ul>
          ) : (
            <p>Nenhum operador cadastrado.</p>
          )}
          <h3 className="font-semibold">Parcerias, produtos e concessões</h3>
          {status.data.partners.length ? (
            <ul className="space-y-2">
              {status.data.partners.map((partner) => (
                <li key={partner.organization + partner.environment} className="break-words">
                  <code>{partner.organization}</code> · {partner.environment} · {partner.stage}
                  <p>{partner.products.map((product) => partnerProducts[product]).join(", ")}</p>
                  <p>
                    Indicações {partner.referral_grants} · Projeções {partner.projection_grants} ·
                    Extratos {partner.statement_grants}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p>Nenhuma parceria cadastrada.</p>
          )}
          <h3 className="font-semibold">Parâmetros de crédito</h3>
          <Versions rows={status.data.credit_parameters} />
          <h3 className="font-semibold">Remuneração</h3>
          <p>Modelos de referência em rascunho {status.data.financial_templates}</p>
          <Versions rows={status.data.financial_rules} />
          <h3 className="font-semibold">Pendências de intervenção</h3>
          <p>
            Atribuições em revisão {status.data.pending_attribution} · Pagamentos em conferência{" "}
            {status.data.pending_payments}
          </p>
        </>
      )}
    </Card>
  );
}
