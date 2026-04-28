import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/StatusBadge";
import { fmtBRL, fmtPercent } from "@/lib/format";
import { Eye, FileText } from "lucide-react";

export const Route = createFileRoute("/_app/proposals/")({ component: ProposalsPage });

function ProposalsPage() {
  const { data: leads = [] } = useQuery({
    queryKey: ["proposals"],
    queryFn: async () => {
      const { data } = await supabase
        .from("leads")
        .select("id, client_name, client_type, property_value, desired_credit, status, brokers(full_name)")
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  return (
    <PageContainer>
      <PageHeader title="Propostas" description="Todas as propostas comerciais ativas" />

      <Card className="border-border/60 shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60">
              <tr className="text-xs uppercase tracking-wider text-muted-foreground">
                <th className="text-left py-3 px-4 font-semibold">Cliente</th>
                <th className="text-left py-3 px-4 font-semibold">Tipo</th>
                <th className="text-right py-3 px-4 font-semibold">Imóvel</th>
                <th className="text-right py-3 px-4 font-semibold">Crédito</th>
                <th className="text-right py-3 px-4 font-semibold">LTV</th>
                <th className="text-left py-3 px-4 font-semibold">Corretor</th>
                <th className="text-left py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4"></th>
              </tr>
            </thead>
            <tbody>
              {leads.map((l) => {
                const ltv = l.property_value ? (Number(l.desired_credit) / Number(l.property_value)) * 100 : 0;
                return (
                  <tr key={l.id} className="border-b last:border-0 hover:bg-accent/40 transition-colors">
                    <td className="py-3 px-4 font-medium flex items-center gap-2">
                      <FileText className="h-4 w-4 text-gold" />
                      {l.client_name}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${l.client_type === "PJ" ? "bg-primary/10 text-primary" : "bg-gold/15 text-gold"}`}>{l.client_type}</span>
                    </td>
                    <td className="py-3 px-4 text-right">{fmtBRL(l.property_value)}</td>
                    <td className="py-3 px-4 text-right font-semibold text-primary">{fmtBRL(l.desired_credit)}</td>
                    <td className="py-3 px-4 text-right">
                      <span className={`font-bold ${ltv > 60 ? "text-destructive" : ltv > 40 ? "text-warning" : "text-success"}`}>
                        {fmtPercent(ltv)}
                      </span>
                    </td>
                    {/* @ts-expect-error relation */}
                    <td className="py-3 px-4 text-muted-foreground">{l.brokers?.full_name ?? "—"}</td>
                    <td className="py-3 px-4"><StatusBadge status={l.status} /></td>
                    <td className="py-3 px-4 text-right">
                      <Link to="/proposals/$id" params={{ id: l.id }}>
                        <Button size="sm" variant="ghost"><Eye className="h-4 w-4" /></Button>
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </PageContainer>
  );
}
