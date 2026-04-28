import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/StatusBadge";
import { fmtBRL, fmtPercent, fmtDate, STATUS_LABELS, STATUS_ORDER } from "@/lib/format";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, User, Building2, FileText, Phone, Mail, MapPin, CheckCircle2, Clock, XCircle, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { useState, useEffect } from "react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/proposals/$id")({ component: ProposalDetail });

const docIconMap = {
  pendente: { icon: Clock, color: "text-warning bg-warning/10" },
  recebido: { icon: AlertCircle, color: "text-blue-600 bg-blue-100" },
  invalido: { icon: XCircle, color: "text-destructive bg-destructive/10" },
  aprovado: { icon: CheckCircle2, color: "text-success bg-success/10" },
};

function ProposalDetail() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [notes, setNotes] = useState("");

  const { data: lead } = useQuery({
    queryKey: ["proposal", id],
    queryFn: async () => {
      const { data } = await supabase.from("leads").select("*, brokers(full_name, email, phone)").eq("id", id).maybeSingle();
      return data;
    },
  });
  const { data: docs = [] } = useQuery({
    queryKey: ["proposal-docs", id],
    queryFn: async () => (await supabase.from("documents").select("*").eq("lead_id", id).order("doc_name")).data ?? [],
  });

  useEffect(() => { if (lead?.internal_notes) setNotes(lead.internal_notes); }, [lead?.internal_notes]);

  if (!lead) {
    return <PageContainer><div className="text-center py-20 text-muted-foreground">Carregando proposta...</div></PageContainer>;
  }

  const ltv = lead.property_value ? (Number(lead.desired_credit) / Number(lead.property_value)) * 100 : 0;

  async function updateStatus(newStatus: string) {
    const { error } = await supabase.from("leads").update({ status: newStatus as never }).eq("id", id);
    if (error) toast.error(error.message);
    else { toast.success("Status atualizado"); qc.invalidateQueries({ queryKey: ["proposal", id] }); }
  }

  async function updateDoc(docId: string, status: string) {
    const { error } = await supabase.from("documents").update({ doc_status: status as never }).eq("id", docId);
    if (error) toast.error(error.message);
    else { toast.success("Documento atualizado"); qc.invalidateQueries({ queryKey: ["proposal-docs", id] }); }
  }

  async function saveNotes() {
    const { error } = await supabase.from("leads").update({ internal_notes: notes }).eq("id", id);
    if (error) toast.error(error.message); else toast.success("Observações salvas");
  }

  const docCounts = {
    aprovado: docs.filter((d) => d.doc_status === "aprovado").length,
    pendente: docs.filter((d) => d.doc_status === "pendente").length,
    total: docs.length,
  };

  return (
    <PageContainer>
      <Button variant="ghost" size="sm" onClick={() => navigate({ to: "/proposals" })} className="mb-4">
        <ArrowLeft className="h-4 w-4 mr-2" /> Voltar
      </Button>

      <PageHeader title={lead.client_name}
        description={`Proposta criada em ${fmtDate(lead.created_at)}`}
        actions={<StatusBadge status={lead.status} className="text-sm px-3 py-1" />} />

      {/* Hero with key numbers */}
      <Card className="p-6 mb-6 gradient-hero text-primary-foreground shadow-elegant border-0">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
          <div>
            <div className="text-xs uppercase tracking-wider opacity-70">Valor do Imóvel</div>
            <div className="text-2xl font-bold mt-1">{fmtBRL(lead.property_value)}</div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider opacity-70">Crédito Solicitado</div>
            <div className="text-2xl font-bold mt-1 text-gold">{fmtBRL(lead.desired_credit)}</div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider opacity-70">LTV</div>
            <div className={cn("text-2xl font-bold mt-1", ltv > 60 ? "text-destructive" : "text-gold")}>{fmtPercent(ltv)}</div>
            <div className="text-[10px] opacity-70">Loan-to-Value</div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider opacity-70">Renda / Faturamento</div>
            <div className="text-2xl font-bold mt-1">{fmtBRL(lead.monthly_income)}</div>
            <div className="text-[10px] opacity-70">/mês</div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left col */}
        <div className="lg:col-span-2 space-y-6">
          {/* Cliente */}
          <Card className="p-6 border-border/60 shadow-card">
            <div className="flex items-center gap-2 mb-4">
              <User className="h-5 w-5 text-gold" />
              <h2 className="font-bold text-primary">Dados do Cliente</h2>
              <span className={`ml-auto text-[10px] font-bold px-2 py-0.5 rounded ${lead.client_type === "PJ" ? "bg-primary/10 text-primary" : "bg-gold/15 text-gold"}`}>{lead.client_type}</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
              <Field icon={<Phone className="h-4 w-4" />} label="Telefone" value={lead.phone} />
              <Field icon={<Mail className="h-4 w-4" />} label="E-mail" value={lead.email} />
              <Field icon={<MapPin className="h-4 w-4" />} label="Cidade" value={lead.city} />
              <Field icon={<Building2 className="h-4 w-4" />} label="Tipo de imóvel" value={lead.property_type} />
            </div>
          </Card>

          {/* Documentos */}
          <Card className="p-6 border-border/60 shadow-card">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-gold" />
                <h2 className="font-bold text-primary">Checklist de Documentos</h2>
              </div>
              <div className="text-sm text-muted-foreground">
                <span className="text-success font-bold">{docCounts.aprovado}</span> /
                <span className="text-warning font-bold"> {docCounts.pendente} pend.</span> /
                <span className="font-bold"> {docCounts.total} total</span>
              </div>
            </div>
            <div className="space-y-2">
              {docs.map((d) => {
                const meta = docIconMap[d.doc_status as keyof typeof docIconMap];
                const Icon = meta.icon;
                return (
                  <div key={d.id} className="flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-accent/40 transition-colors">
                    <div className={cn("h-8 w-8 rounded-lg flex items-center justify-center", meta.color)}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="flex-1 font-medium text-sm">{d.doc_name}</div>
                    <Select value={d.doc_status} onValueChange={(v) => updateDoc(d.id, v)}>
                      <SelectTrigger className="w-36 h-8 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pendente">Pendente</SelectItem>
                        <SelectItem value="recebido">Recebido</SelectItem>
                        <SelectItem value="invalido">Inválido</SelectItem>
                        <SelectItem value="aprovado">Aprovado</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Observações */}
          <Card className="p-6 border-border/60 shadow-card">
            <h2 className="font-bold text-primary mb-3">Observações Internas</h2>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} placeholder="Notas internas sobre a proposta..." />
            <div className="mt-3 flex justify-end">
              <Button onClick={saveNotes} className="gradient-primary text-primary-foreground">Salvar observações</Button>
            </div>
          </Card>
        </div>

        {/* Right col */}
        <div className="space-y-6">
          <Card className="p-6 border-border/60 shadow-card">
            <h2 className="font-bold text-primary mb-3">Status da Proposta</h2>
            <Select value={lead.status} onValueChange={updateStatus}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {STATUS_ORDER.map((s) => <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground mt-2">Mudar o status registra automaticamente no histórico.</p>
          </Card>

          <Card className="p-6 border-border/60 shadow-card">
            <h2 className="font-bold text-primary mb-3">Corretor Responsável</h2>
            {/* @ts-expect-error relation */}
            {lead.brokers ? (
              <div className="space-y-2 text-sm">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full gradient-gold text-gold-foreground flex items-center justify-center font-bold">
                    {/* @ts-expect-error */}
                    {lead.brokers.full_name.split(" ").slice(0, 2).map((s) => s[0]).join("")}
                  </div>
                  <div>
                    {/* @ts-expect-error */}
                    <div className="font-semibold">{lead.brokers.full_name}</div>
                    {/* @ts-expect-error */}
                    <div className="text-xs text-muted-foreground">{lead.brokers.email}</div>
                  </div>
                </div>
              </div>
            ) : <div className="text-sm text-muted-foreground">Sem corretor</div>}
          </Card>

          <Card className="p-6 border-border/60 shadow-card">
            <h2 className="font-bold text-primary mb-2">Origem & Banco</h2>
            <div className="text-sm space-y-1">
              <div><span className="text-muted-foreground">Origem:</span> <span className="font-medium">{lead.origin || "—"}</span></div>
              <div><span className="text-muted-foreground">Atualizado em:</span> <span className="font-medium">{fmtDate(lead.updated_at)}</span></div>
            </div>
          </Card>

          <Link to="/messages">
            <Button variant="outline" className="w-full">📨 Ver mensagens prontas</Button>
          </Link>
        </div>
      </div>
    </PageContainer>
  );
}

function Field({ icon, label, value }: { icon: React.ReactNode; label: string; value: string | null | undefined }) {
  return (
    <div className="flex items-start gap-2">
      <div className="text-muted-foreground mt-0.5">{icon}</div>
      <div className="flex-1 min-w-0">
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className="font-medium truncate">{value || "—"}</div>
      </div>
    </div>
  );
}
