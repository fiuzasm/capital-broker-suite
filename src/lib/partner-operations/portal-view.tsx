import { PORTAL } from "@/lib/identity/contract";
import { fmtDate } from "@/lib/format";
import type { PartnerProjection } from "./contract";
import { partnerCommissionStatus, partnerOpportunityStatus, partnerProducts } from "./labels";

export type PartnerPortalView = {
  operations: PartnerProjection | null;
  statement: PartnerProjection | null;
  receipts?: string[];
  referralEvent?: string;
  referralStatus?: "received" | "retry";
};

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function NextPage({ items, query }: { items: { created_at: string }[]; query: string }) {
  if (items.length < 25) return null;
  return (
    <a
      className="underline"
      href={`${PORTAL}?${query}=${encodeURIComponent(items.at(-1)!.created_at)}`}
    >
      Ver anteriores
    </a>
  );
}

export function PartnerPortal({ data }: { data: PartnerPortalView }) {
  const { operations, statement, referralEvent, referralStatus } = data;
  if (!operations && !statement && !referralEvent && !referralStatus) return null;
  return (
    <section
      className="min-w-0 space-y-4 rounded-xl border bg-card p-5 sm:p-7"
      aria-labelledby="partnership"
    >
      <h2 id="partnership" className="font-serif text-2xl font-semibold">
        Parceria comercial
      </h2>
      {referralStatus === "received" && (
        <p role="status" className="text-sm">
          Indicação recebida para acompanhamento.
        </p>
      )}
      {referralStatus === "retry" && (
        <p role="alert" className="text-sm">
          Não foi possível receber a indicação. Confira os dados e tente novamente.
        </p>
      )}
      {referralEvent && (
        <form
          action={`${PORTAL}/indicar`}
          method="post"
          className="grid gap-3 rounded-lg border p-4"
        >
          <h3 className="font-semibold">Encaminhar oportunidade</h3>
          <input type="hidden" name="event" value={referralEvent} />
          <label className="grid gap-1 text-sm">
            Referência única do atendimento
            <input
              name="case_reference"
              type="text"
              maxLength={36}
              required
              className="rounded-md border px-3 py-2"
            />
          </label>
          <label className="grid gap-1 text-sm">
            Produto
            <select name="product" required className="rounded-md border px-3 py-2">
              {Object.entries(partnerProducts).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Crédito solicitado (R$)
            <input
              name="requested_amount"
              inputMode="decimal"
              required
              maxLength={16}
              className="rounded-md border px-3 py-2"
            />
          </label>
          <button
            type="submit"
            className="min-h-11 rounded-md bg-primary px-3 text-primary-foreground"
          >
            Registrar indicação
          </button>
        </form>
      )}
      {operations?.scope === "opportunities" && (
        <div className="space-y-2">
          <h3 className="font-semibold">Minhas indicações</h3>
          {operations.items.length === 0 ? (
            <p className="text-sm">Nenhuma indicação disponível.</p>
          ) : (
            <ul className="divide-y">
              {operations.items.map((row) => (
                <li key={row.id} className="grid gap-1 py-2 text-sm">
                  <span className="font-medium">
                    {partnerProducts[row.product]} · {partnerOpportunityStatus[row.state]}
                  </span>
                  <span className="break-all text-muted-foreground">
                    {fmtDate(row.created_at)} · {row.id}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <NextPage items={operations.items} query="indicacoesAntes" />
        </div>
      )}
      {statement?.scope === "statement" && (
        <div className="space-y-2">
          <h3 className="font-semibold">Extrato de comissões</h3>
          {statement.items.length === 0 ? (
            <p className="text-sm">Nenhuma comissão disponível.</p>
          ) : (
            <ul className="divide-y">
              {statement.items.map((row) => (
                <li key={row.id} className="grid gap-1 py-2 text-sm">
                  <span className="font-medium">
                    {partnerProducts[row.product]} · {partnerCommissionStatus[row.state]}
                  </span>
                  <span>{money.format(Number(row.amount))}</span>
                  {data.receipts?.includes(row.id) && (
                    <a className="w-fit underline" href={`${PORTAL}/comprovante?id=${row.id}`}>
                      Baixar comprovante
                    </a>
                  )}
                  {row.statement.length > 0 && (
                    <details>
                      <summary className="min-h-11 cursor-pointer underline">
                        Histórico do repasse
                      </summary>
                      <ul>
                        {row.statement.map((entry, index) => (
                          <li key={`${entry.at}:${index}`}>
                            {fmtDate(entry.at)} · {partnerCommissionStatus[entry.state]} ·{" "}
                            {money.format(Number(entry.amount))}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
          <NextPage items={statement.items} query="extratoAntes" />
        </div>
      )}
    </section>
  );
}
