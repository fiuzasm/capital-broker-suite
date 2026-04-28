import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { AlertTriangle, FileX, Clock, FileQuestion, ArrowRight } from "lucide-react";
import { computePreAnalysis, smartChecklist, slaForLead, type DocReq, type StageSla } from "@/lib/preAnalysis";
import { STATUS_LABELS } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/pending")({ component: PendingCenter });

function PendingCenter() {
  const { data, isLoading } = useQuery({
    queryKey: ["pending-center"],
    queryFn: async () => {
      const [leadsRes, docsRes, reqsRes, slaRes] = await Promise.all([
        supabase.from("leads").select("*"),
        supabase.from("document_versions").select("lead_id, doc_name, is_current").eq("is_current", true),
        supabase.from("document_requirements").select("*").eq("active", true),
        supabase.from("stage_sla").select("*"),
      ]);
      return {
        leads: leadsRes.data ?? [],
        docs: docsRes.data ?? [],
        reqs: (reqsRes.data ?? []) as DocReq[],
        slas: (slaRes.data ?? []) as StageSla[],
      };
    },
  });

  if (isLoading || !data) {
    return <PageContainer><div className="text-center py-20 text-muted-foreground">Carregando central...</div></PageContainer>;
  }

  const buckets = {
    docsFaltando: [] as any[],
    dadosIncompletos: [] as any[],
    paradas: [] as any[],
    atrasadas: [] as any[],
  };

  const now = Date.now();
  data.leads.forEach((l: any) => {
    const leadDocs = data.docs.filter((d) => d.lead_id === l.id).map((d) => d.doc_name);
    const required = smartChecklist(data.reqs, l).map((r) => r.doc_name);
    const missing = required.filter((r) =>
      !leadDocs.some((u) => u.toLowerCase().includes(r.toLowerCase()) || r.toLowerCase().includes(u.toLowerCase())),
    );
    if (missing.length > 0) buckets.docsFaltando.push({ ...l, missing });

    const incomplete: string[] = [];
    if (!l.phone) incomplete.push("telefone");
    if (!l.email) incomplete.push("e-mail");
    if (!l.property_value) incomplete.push("valor do imóvel");
    if (!l.monthly_income) incomplete.push("renda");
    if (!l.marital_status) incomplete.push("estado civil");
    if (incomplete.length > 0) buckets.dadosIncompletos.push({ ...l, incomplete });

    const updated = new Date(l.updated_at).getTime();
    const days = Math.floor((now - updated) / (1000 * 60 * 60 * 24));
    if (days >= 7 && !["aprovado", "pago", "perdido", "reprovado"].includes(l.status)) {
      buckets.paradas.push({ ...l, days });
    }

    const sla = slaForLead(l.status, l.last_stage_change_at ?? l.updated_at, data.slas);
    if (sla.status === "atrasado") buckets.atrasadas.push({ ...l, ...sla });
  });

  return (
    <PageContainer className="max-w-none">
      <PageHeader
        title="Central de Pendências"
        description="Tudo que precisa de atenção: documentos, dados, propostas paradas e SLA estourado"
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <KPI icon={FileX} label="Docs faltando" count={buckets.docsFaltando.length} color="text-destructive" />
        <KPI icon={FileQuestion} label="Dados incompletos" count={buckets.dadosIncompletos.length} color="text-amber-600" />
        <KPI icon={Clock} label="Propostas paradas" count={buckets.paradas.length} color="text-orange-600" />
        <KPI icon={AlertTriangle} label="SLA atrasado" count={buckets.atrasadas.length} color="text-red-700" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Bucket title="Documentos faltando" icon={FileX} items={buckets.docsFaltando}
          render={(l: any) => <span className="text-xs text-muted-foreground">Faltam: {l.missing.slice(0, 3).join(", ")}{l.missing.length > 3 && ` +${l.missing.length - 3}`}</span>} />
        <Bucket title="Dados incompletos" icon={FileQuestion} items={buckets.dadosIncompletos}
          render={(l: any) => <span className="text-xs text-muted-foreground">Falta: {l.incomplete.join(", ")}</span>} />
        <Bucket title="Propostas paradas (≥7 dias sem update)" icon={Clock} items={buckets.paradas}
          render={(l: any) => <span className="text-xs text-amber-600">{l.days} dias parado · {STATUS_LABELS[l.status] ?? l.status}</span>} />
        <Bucket title="SLA atrasado" icon={AlertTriangle} items={buckets.atrasadas}
          render={(l: any) => <span className="text-xs text-destructive">{l.daysInStage} dias na etapa (limite: {l.sla?.max_days})</span>} />
      </div>
    </PageContainer>
  );
}

function KPI({ icon: Icon, label, count, color }: any) {
  return (
    <Card className="p-4 border-border/60 shadow-card">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className={cn("text-2xl font-bold", color)}>{count}</div>
        </div>
        <Icon className={cn("h-8 w-8 opacity-50", color)} />
      </div>
    </Card>
  );
}

function Bucket({ title, icon: Icon, items, render }: any) {
  return (
    <Card className="p-5 border-border/60 shadow-card">
      <div className="flex items-center gap-2 mb-3 pb-3 border-b">
        <Icon className="h-4 w-4 text-primary" />
        <h3 className="font-semibold">{title}</h3>
        <span className="text-xs font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-full ml-auto">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <div className="text-center py-8 text-sm text-muted-foreground">Nenhuma pendência ✨</div>
      ) : (
        <div className="space-y-2 max-h-[400px] overflow-y-auto">
          {items.slice(0, 30).map((l: any) => (
            <Link key={l.id} to="/leads/$id" params={{ id: l.id }}
              className="flex items-center justify-between p-2 rounded hover:bg-accent/50 transition-colors group">
              <div className="min-w-0">
                <div className="text-sm font-medium truncate">{l.client_name}</div>
                {render(l)}
              </div>
              <ArrowRight className="h-4 w-4 opacity-0 group-hover:opacity-100 transition-opacity" />
            </Link>
          ))}
        </div>
      )}
    </Card>
  );
}
