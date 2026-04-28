import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { fmtBRL } from "@/lib/format";
import { Plus, Mail, Phone, MapPin } from "lucide-react";

export const Route = createFileRoute("/_app/brokers")({ component: BrokersPage });

function BrokersPage() {
  const { data: brokers = [] } = useQuery({
    queryKey: ["brokers-page"],
    queryFn: async () => {
      const { data } = await supabase.from("brokers").select("*").order("full_name");
      return data ?? [];
    },
  });
  const { data: leads = [] } = useQuery({
    queryKey: ["leads-for-brokers"],
    queryFn: async () => (await supabase.from("leads").select("id,broker_id,status,desired_credit")).data ?? [],
  });
  const { data: commissions = [] } = useQuery({
    queryKey: ["commissions-for-brokers"],
    queryFn: async () => (await supabase.from("commissions").select("broker_id,amount")).data ?? [],
  });

  return (
    <PageContainer>
      <PageHeader title="Corretores" description={`${brokers.length} corretores cadastrados`}
        actions={<Button className="gradient-primary text-primary-foreground shadow-elegant"><Plus className="h-4 w-4 mr-2" />Novo Corretor</Button>} />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {brokers.map((b) => {
          const blLeads = leads.filter((l) => l.broker_id === b.id);
          const aprov = blLeads.filter((l) => ["aprovado", "contrato_emitido", "pago"].includes(l.status)).length;
          const com = commissions.filter((c) => c.broker_id === b.id).reduce((s, c) => s + Number(c.amount || 0), 0);
          const conv = blLeads.length ? (aprov / blLeads.length) * 100 : 0;
          return (
            <Card key={b.id} className="p-5 shadow-card hover:shadow-elegant transition-all border-border/60">
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 rounded-full gradient-primary text-primary-foreground flex items-center justify-center font-bold text-sm shadow-elegant">
                    {b.full_name.split(" ").slice(0, 2).map((s: string) => s[0]).join("")}
                  </div>
                  <div>
                    <div className="font-bold text-primary">{b.full_name}</div>
                    <div className="text-xs text-muted-foreground">Comissão: {b.commission_percent}%</div>
                  </div>
                </div>
                <span className={`text-[10px] font-bold uppercase px-2 py-1 rounded-full ${
                  b.status === "ativo" ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"
                }`}>{b.status}</span>
              </div>

              <div className="space-y-1.5 text-xs text-muted-foreground mb-4">
                <div className="flex items-center gap-2"><Mail className="h-3 w-3" />{b.email}</div>
                <div className="flex items-center gap-2"><Phone className="h-3 w-3" />{b.phone}</div>
                <div className="flex items-center gap-2"><MapPin className="h-3 w-3" />{b.city}</div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Leads</div>
                  <div className="font-bold text-primary">{blLeads.length}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Aprov.</div>
                  <div className="font-bold text-success">{aprov}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Conv.</div>
                  <div className="font-bold text-gold">{conv.toFixed(0)}%</div>
                </div>
              </div>
              <div className="mt-3 pt-3 border-t">
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Comissão gerada</div>
                <div className="font-bold text-lg text-primary">{fmtBRL(com)}</div>
              </div>
            </Card>
          );
        })}
      </div>
    </PageContainer>
  );
}
