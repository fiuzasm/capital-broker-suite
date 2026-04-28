import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { fmtBRL } from "@/lib/format";
import { STATUS_LABELS, STATUS_ORDER } from "@/lib/format";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from "recharts";

export const Route = createFileRoute("/_app/reports")({ component: ReportsPage });

const COLORS = ["#0A1F44", "#C9A961", "#10B981", "#F59E0B", "#8B5CF6", "#EF4444", "#06B6D4", "#84CC16"];

function ReportsPage() {
  const { data: leads = [] } = useQuery({
    queryKey: ["reports-leads"],
    queryFn: async () => (await supabase.from("leads").select("id,broker_id,status,desired_credit,created_at,brokers(full_name)")).data ?? [],
  });

  // por corretor
  const byBroker = Object.values(
    leads.reduce<Record<string, { name: string; leads: number; volume: number; aprov: number }>>((acc, l) => {
      // @ts-expect-error relation
      const name = l.brokers?.full_name ?? "Sem corretor";
      acc[name] ??= { name, leads: 0, volume: 0, aprov: 0 };
      acc[name].leads += 1;
      acc[name].volume += Number(l.desired_credit || 0);
      if (["aprovado", "contrato_emitido", "pago"].includes(l.status)) acc[name].aprov += 1;
      return acc;
    }, {}),
  );

  // por status
  const byStatus = STATUS_ORDER.map((s) => ({
    name: STATUS_LABELS[s],
    value: leads.filter((l) => l.status === s).length,
  })).filter((x) => x.value > 0);

  // conversão geral
  const aprov = leads.filter((l) => ["aprovado", "contrato_emitido", "pago"].includes(l.status)).length;
  const conversao = leads.length ? (aprov / leads.length) * 100 : 0;

  return (
    <PageContainer>
      <PageHeader title="Relatórios" description="Análise de performance e conversão da operação" />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <Card className="p-5 border-border/60 shadow-card">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Taxa de conversão</div>
          <div className="text-3xl font-bold text-primary mt-2">{conversao.toFixed(1)}%</div>
          <div className="text-xs text-muted-foreground mt-1">{aprov} de {leads.length} leads</div>
        </Card>
        <Card className="p-5 border-border/60 shadow-card">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Volume aprovado</div>
          <div className="text-3xl font-bold text-success mt-2">
            {fmtBRL(leads.filter((l) => ["aprovado", "contrato_emitido", "pago"].includes(l.status)).reduce((s, l) => s + Number(l.desired_credit || 0), 0))}
          </div>
        </Card>
        <Card className="p-5 border-border/60 shadow-card">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Volume solicitado total</div>
          <div className="text-3xl font-bold text-gold mt-2">
            {fmtBRL(leads.reduce((s, l) => s + Number(l.desired_credit || 0), 0))}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6 border-border/60 shadow-card">
          <h2 className="font-bold text-primary mb-4">Volume por Corretor</h2>
          <ResponsiveContainer width="100%" height={320}>
            <BarChart data={byBroker}>
              <XAxis dataKey="name" tick={{ fontSize: 11 }} angle={-15} textAnchor="end" height={70} />
              <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
              <Tooltip formatter={(v: number) => fmtBRL(v)} />
              <Bar dataKey="volume" fill="#C9A961" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card className="p-6 border-border/60 shadow-card">
          <h2 className="font-bold text-primary mb-4">Distribuição por Etapa</h2>
          <ResponsiveContainer width="100%" height={320}>
            <PieChart>
              <Pie data={byStatus} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100} label={(e) => e.name}>
                {byStatus.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </Card>

        <Card className="p-6 lg:col-span-2 border-border/60 shadow-card">
          <h2 className="font-bold text-primary mb-4">Performance por Corretor</h2>
          <table className="w-full text-sm">
            <thead className="text-xs uppercase tracking-wider text-muted-foreground">
              <tr className="border-b">
                <th className="text-left py-2 font-semibold">Corretor</th>
                <th className="text-right py-2 font-semibold">Leads</th>
                <th className="text-right py-2 font-semibold">Aprovadas</th>
                <th className="text-right py-2 font-semibold">Volume</th>
                <th className="text-right py-2 font-semibold">Conversão</th>
              </tr>
            </thead>
            <tbody>
              {byBroker.map((b) => (
                <tr key={b.name} className="border-b last:border-0 hover:bg-accent/40">
                  <td className="py-2 font-medium">{b.name}</td>
                  <td className="py-2 text-right">{b.leads}</td>
                  <td className="py-2 text-right text-success font-bold">{b.aprov}</td>
                  <td className="py-2 text-right font-bold text-primary">{fmtBRL(b.volume)}</td>
                  <td className="py-2 text-right text-gold font-bold">{b.leads ? ((b.aprov / b.leads) * 100).toFixed(0) : 0}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </PageContainer>
  );
}
