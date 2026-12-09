import { ScrollRegion } from "@/components/ui/scroll-region";
import { readAllRows } from "@/lib/read-all-rows";
import { QueryFeedback } from "@/components/QueryFeedback";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { StatCard } from "@/components/StatCard";
import { fmtBRL } from "@/lib/format";
import { DollarSign, Clock, CheckCircle2, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/commissions")({ component: CommissionsPage });

const statusMeta = {
  pendente: { label: "Pendente", classes: "bg-warning/15 text-warning-text" },
  liberada: { label: "Liberada", classes: "bg-blue-100 text-blue-800" },
  paga: { label: "Paga", classes: "bg-success/10 text-success-text" },
};

function CommissionsPage() {
  const query = useQuery({
    retry: false,
    networkMode: "always",
    queryKey: ["commissions-page"],
    queryFn: async ({ signal }) => {
      const rows = await readAllRows((after, limit) => {
        const page = supabase
          .from("commissions")
          .select("*, brokers(full_name), leads(client_name)");
        return (after ? page.gt("id", after) : page)
          .order("id")
          .limit(limit)
          .abortSignal(signal)
          .retry(false);
      });
      return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
  });

  if (query.isPending || query.isError) {
    return (
      <PageContainer>
        <PageHeader title="Comissões" />
        <QueryFeedback error={query.error} onRetry={() => void query.refetch()} />
      </PageContainer>
    );
  }
  const commissions = query.data;

  const total = commissions.reduce((s, c) => s + Number(c.amount || 0), 0);
  const paga = commissions
    .filter((c) => c.status === "paga")
    .reduce((s, c) => s + Number(c.amount || 0), 0);
  const liberada = commissions
    .filter((c) => c.status === "liberada")
    .reduce((s, c) => s + Number(c.amount || 0), 0);
  const pendente = commissions
    .filter((c) => c.status === "pendente")
    .reduce((s, c) => s + Number(c.amount || 0), 0);

  return (
    <PageContainer>
      <PageHeader title="Comissões" description="Gestão financeira e relatório de comissões" />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <StatCard
          label="Total previsto"
          value={fmtBRL(total)}
          wideValue
          icon={DollarSign}
          accent="primary"
        />
        <StatCard
          label="Pendente"
          value={fmtBRL(pendente)}
          wideValue
          icon={Clock}
          accent="warning"
        />
        <StatCard
          label="Liberada"
          value={fmtBRL(liberada)}
          wideValue
          icon={CheckCircle2}
          accent="primary"
        />
        <StatCard label="Paga" value={fmtBRL(paga)} wideValue icon={Wallet} accent="success" />
      </div>

      <Card className="border-border/60 shadow-card overflow-hidden">
        <ScrollRegion label="Comissões">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60">
              <tr className="text-xs uppercase tracking-wider text-muted-foreground">
                <th className="text-left py-3 px-4 font-semibold">Operação</th>
                <th className="text-left py-3 px-4 font-semibold">Corretor</th>
                <th className="text-right py-3 px-4 font-semibold">Valor da operação</th>
                <th className="text-right py-3 px-4 font-semibold">%</th>
                <th className="text-right py-3 px-4 font-semibold">Comissão</th>
                <th className="text-left py-3 px-4 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {commissions.map((c) => (
                <tr key={c.id} className="border-b last:border-0 hover:bg-accent/40">
                  <td className="py-3 px-4 font-medium">{c.leads?.client_name ?? "—"}</td>
                  <td className="py-3 px-4 text-muted-foreground">{c.brokers?.full_name ?? "—"}</td>
                  <td className="py-3 px-4 text-right">{fmtBRL(c.operation_value)}</td>
                  <td className="py-3 px-4 text-right">{c.percent}%</td>
                  <td className="py-3 px-4 text-right font-bold text-primary">
                    {fmtBRL(c.amount)}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={cn(
                        "text-[10px] font-bold uppercase px-2 py-1 rounded-full",
                        statusMeta[c.status as keyof typeof statusMeta].classes,
                      )}
                    >
                      {statusMeta[c.status as keyof typeof statusMeta].label}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </Card>
    </PageContainer>
  );
}
