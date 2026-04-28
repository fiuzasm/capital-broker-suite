import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { Card } from "@/components/ui/card";
import { fmtBRL, fmtNumber } from "@/lib/format";
import {
  Users, UserPlus, FileSearch, FileWarning, CheckCircle2, XCircle,
  Banknote, TrendingUp, Trophy,
} from "lucide-react";

export const Route = createFileRoute("/_app/dashboard")({ component: Dashboard });

function Dashboard() {
  const { data: leads = [] } = useQuery({
    queryKey: ["leads-all"],
    queryFn: async () => {
      const { data } = await supabase.from("leads").select("id,status,desired_credit,broker_id,created_at");
      return data ?? [];
    },
  });
  const { data: brokers = [] } = useQuery({
    queryKey: ["brokers-all"],
    queryFn: async () => {
      const { data } = await supabase.from("brokers").select("id,full_name,city,status,commission_percent");
      return data ?? [];
    },
  });
  const { data: docs = [] } = useQuery({
    queryKey: ["docs-pending"],
    queryFn: async () => {
      const { data } = await supabase.from("documents").select("id,doc_status").eq("doc_status", "pendente");
      return data ?? [];
    },
  });
  const { data: commissions = [] } = useQuery({
    queryKey: ["commissions-all"],
    queryFn: async () => {
      const { data } = await supabase.from("commissions").select("id,broker_id,amount,status");
      return data ?? [];
    },
  });

  const total = leads.length;
  const novos = leads.filter((l) => l.status === "novo_lead").length;
  const analise = leads.filter((l) => ["em_analise_interna", "defesa_enviada_banco"].includes(l.status)).length;
  const aprovadas = leads.filter((l) => ["aprovado", "contrato_emitido", "pago"].includes(l.status)).length;
  const reprovadas = leads.filter((l) => l.status === "reprovado").length;
  const volume = leads.reduce((s, l) => s + Number(l.desired_credit || 0), 0);
  const comissaoTotal = commissions.reduce((s, c) => s + Number(c.amount || 0), 0);

  // Ranking
  const ranking = brokers
    .map((b) => {
      const blLeads = leads.filter((l) => l.broker_id === b.id);
      const aprov = blLeads.filter((l) => ["aprovado", "contrato_emitido", "pago"].includes(l.status)).length;
      const com = commissions.filter((c) => c.broker_id === b.id).reduce((s, c) => s + Number(c.amount || 0), 0);
      return { ...b, leadsCount: blLeads.length, approved: aprov, commission: com };
    })
    .sort((a, b) => b.commission - a.commission)
    .slice(0, 6);

  return (
    <PageContainer>
      <PageHeader title="Dashboard" description="Visão geral da operação Ferreira Costa Capital" />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <StatCard label="Total de leads" value={fmtNumber(total)} icon={Users} accent="primary" />
        <StatCard label="Leads novos" value={fmtNumber(novos)} icon={UserPlus} accent="gold" highlight />
        <StatCard label="Em análise" value={fmtNumber(analise)} icon={FileSearch} accent="primary" />
        <StatCard label="Docs pendentes" value={fmtNumber(docs.length)} icon={FileWarning} accent="warning" />
        <StatCard label="Aprovadas" value={fmtNumber(aprovadas)} icon={CheckCircle2} accent="success" />
        <StatCard label="Reprovadas" value={fmtNumber(reprovadas)} icon={XCircle} accent="destructive" />
        <StatCard label="Volume solicitado" value={fmtBRL(volume)} icon={Banknote} accent="primary" hint="Total em propostas" />
        <StatCard label="Comissão prevista" value={fmtBRL(comissaoTotal)} icon={TrendingUp} accent="gold" hint="Pipeline aprovado+" highlight />
      </div>

      <Card className="p-6 shadow-card border-border/60">
        <div className="flex items-center justify-between mb-5">
          <div>
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-gold" />
              <h2 className="text-lg font-bold text-primary">Ranking de Corretores</h2>
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">Por comissão gerada (aprovadas e pagas)</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-xs uppercase text-muted-foreground tracking-wider">
                <th className="text-left py-3 px-2 font-semibold">#</th>
                <th className="text-left py-3 px-2 font-semibold">Corretor</th>
                <th className="text-left py-3 px-2 font-semibold">Cidade</th>
                <th className="text-right py-3 px-2 font-semibold">Leads</th>
                <th className="text-right py-3 px-2 font-semibold">Aprovadas</th>
                <th className="text-right py-3 px-2 font-semibold">Comissão</th>
              </tr>
            </thead>
            <tbody>
              {ranking.map((b, i) => (
                <tr key={b.id} className="border-b last:border-0 hover:bg-accent/40 transition-colors">
                  <td className="py-3 px-2">
                    <span className={`inline-flex items-center justify-center h-7 w-7 rounded-full text-xs font-bold ${
                      i === 0 ? "gradient-gold text-gold-foreground shadow-gold" :
                      i === 1 ? "bg-secondary text-secondary-foreground" :
                      i === 2 ? "bg-amber-100 text-amber-800" : "bg-muted text-muted-foreground"
                    }`}>{i + 1}</span>
                  </td>
                  <td className="py-3 px-2 font-medium">{b.full_name}</td>
                  <td className="py-3 px-2 text-muted-foreground">{b.city}</td>
                  <td className="py-3 px-2 text-right">{b.leadsCount}</td>
                  <td className="py-3 px-2 text-right text-success font-semibold">{b.approved}</td>
                  <td className="py-3 px-2 text-right font-bold text-primary">{fmtBRL(b.commission)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </PageContainer>
  );
}
