import { ScrollRegion } from "@/components/ui/scroll-region";
import { readAllRows } from "@/lib/read-all-rows";
import { QueryFeedback } from "@/components/QueryFeedback";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { fmtBRL } from "@/lib/format";
import { STATUS_LABELS, STATUS_ORDER } from "@/lib/format";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import { Download } from "lucide-react";

export const Route = createFileRoute("/_app/reports")({ component: ReportsPage });

const COLORS = [
  "#1F232C",
  "#F5B301",
  "#10B981",
  "#F59E0B",
  "#8B5CF6",
  "#EF4444",
  "#06B6D4",
  "#84CC16",
];

function ReportsPage() {
  const [exporting, setExporting] = useState(false);
  const report = useQuery({
    retry: false,
    networkMode: "always",
    queryKey: ["reports-leads"],
    queryFn: ({ signal }) =>
      readAllRows((after, limit) => {
        const query = supabase
          .from("leads")
          .select("id,broker_id,status,desired_credit,brokers(full_name)");
        return (after ? query.gt("id", after) : query)
          .order("id")
          .limit(limit)
          .abortSignal(signal)
          .retry(false);
      }),
  });
  if (report.isError || report.isPending) {
    return (
      <PageContainer>
        <PageHeader
          title="Relatórios"
          actions={
            <Button disabled>
              <Download className="mr-2 h-4 w-4" /> Exportar PDF
            </Button>
          }
        />
        <QueryFeedback error={report.error} onRetry={() => void report.refetch()} />
      </PageContainer>
    );
  }

  const leads = report.data;

  // por corretor
  const byBroker = Object.values(
    leads.reduce<
      Record<string, { key: string; name: string; leads: number; volume: number; aprov: number }>
    >((acc, l) => {
      const key = l.broker_id ?? "unassigned";
      const name = l.brokers?.full_name ?? "Sem corretor";
      acc[key] ??= { key, name, leads: 0, volume: 0, aprov: 0 };
      acc[key].leads += 1;
      acc[key].volume += Number(l.desired_credit || 0);
      if (["aprovado", "contrato_emitido", "pago"].includes(l.status)) acc[key].aprov += 1;
      return acc;
    }, {}),
  );

  // por status
  const byStatus = STATUS_ORDER.map((s) => ({
    name: STATUS_LABELS[s],
    value: leads.filter((l) => l.status === s).length,
  })).filter((x) => x.value > 0);

  // conversão geral
  const aprov = leads.filter((l) =>
    ["aprovado", "contrato_emitido", "pago"].includes(l.status),
  ).length;
  const conversao = leads.length ? (aprov / leads.length) * 100 : 0;

  const exportPdf = async () => {
    if (exporting || report.isFetching) return;
    setExporting(true);
    try {
      const { generateReportPdf, fmt } = await import("@/lib/generateReportPdf");
      generateReportPdf(
        {
          title: "Relatório de Performance",
          subtitle: `Conversão geral: ${conversao.toFixed(1)}% · ${aprov} de ${leads.length} leads`,
          sections: [
            {
              title: "Distribuição por Etapa",
              columns: [
                { key: "name", label: "Etapa" },
                { key: "value", label: "Leads", align: "right" },
              ],
              rows: byStatus,
              summary: [
                { label: "Conversão", value: `${conversao.toFixed(1)}%` },
                {
                  label: "Vol. aprovado",
                  value: fmt.brl(
                    leads
                      .filter((l) => ["aprovado", "contrato_emitido", "pago"].includes(l.status))
                      .reduce((s, l) => s + Number(l.desired_credit || 0), 0),
                  ),
                },
                {
                  label: "Vol. total",
                  value: fmt.brl(leads.reduce((s, l) => s + Number(l.desired_credit || 0), 0)),
                },
              ],
            },
            {
              title: "Performance por Corretor",
              columns: [
                { key: "name", label: "Corretor" },
                { key: "leads", label: "Leads", align: "right" },
                { key: "aprov", label: "Aprov.", align: "right" },
                {
                  key: "volume",
                  label: "Volume",
                  align: "right",
                  format: (v) => fmt.brl(Number(v)),
                },
                {
                  key: "conv",
                  label: "Conv.",
                  align: "right",
                  format: (v) => `${Number(v).toFixed(0)}%`,
                },
              ],
              rows: byBroker.map((b) => ({ ...b, conv: b.leads ? (b.aprov / b.leads) * 100 : 0 })),
            },
          ],
        },
        `relatorio_performance_${new Date().toISOString().slice(0, 10)}.pdf`,
      );
    } catch {
      toast.error("Não foi possível gerar o PDF. Tente novamente.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Relatórios"
        description="Análise de performance e conversão da operação"
        actions={
          <Button onClick={() => void exportPdf()} disabled={exporting || report.isFetching}>
            <Download className="h-4 w-4 mr-2" /> {exporting ? "Gerando PDF…" : "Exportar PDF"}
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <Card className="p-5 border-border/60 shadow-card">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            Taxa de conversão
          </div>
          <div className="text-3xl font-bold text-primary mt-2">{conversao.toFixed(1)}%</div>
          <div className="text-xs text-muted-foreground mt-1">
            {aprov} de {leads.length} leads
          </div>
        </Card>
        <Card className="p-5 border-border/60 shadow-card">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            Volume aprovado
          </div>
          <div className="text-3xl font-bold text-success-text mt-2">
            {fmtBRL(
              leads
                .filter((l) => ["aprovado", "contrato_emitido", "pago"].includes(l.status))
                .reduce((s, l) => s + Number(l.desired_credit || 0), 0),
            )}
          </div>
        </Card>
        <Card className="p-5 border-border/60 shadow-card">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            Volume solicitado total
          </div>
          <div className="text-3xl font-bold text-gold-text mt-2">
            {fmtBRL(leads.reduce((s, l) => s + Number(l.desired_credit || 0), 0))}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6 border-border/60 shadow-card">
          <h2 className="font-bold text-primary mb-4">Volume por Corretor</h2>
          <ResponsiveContainer width="100%" height={320}>
            <BarChart data={byBroker}>
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11 }}
                angle={-15}
                textAnchor="end"
                height={70}
              />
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
              <Pie
                data={byStatus}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                outerRadius={100}
                label={(e) => e.name}
              >
                {byStatus.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </Card>

        <Card className="p-6 lg:col-span-2 border-border/60 shadow-card">
          <h2 className="font-bold text-primary mb-4">Performance por Corretor</h2>
          <ScrollRegion label="Performance por corretor">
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
                  <tr key={b.key} className="border-b last:border-0 hover:bg-accent/40">
                    <td className="py-2 font-medium">{b.name}</td>
                    <td className="py-2 text-right">{b.leads}</td>
                    <td className="py-2 text-right text-success-text font-bold">{b.aprov}</td>
                    <td className="py-2 text-right font-bold text-primary">{fmtBRL(b.volume)}</td>
                    <td className="py-2 text-right text-gold-text font-bold">
                      {b.leads ? ((b.aprov / b.leads) * 100).toFixed(0) : 0}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        </Card>
      </div>
    </PageContainer>
  );
}
