import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/StatusBadge";
import { fmtBRL } from "@/lib/format";
import { Search, Plus, Eye } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { STATUS_LABELS, STATUS_ORDER } from "@/lib/format";
import { NewLeadDialog } from "@/components/NewLeadDialog";

export const Route = createFileRoute("/_app/leads/")({ component: LeadsPage });

function LeadsPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [newOpen, setNewOpen] = useState(false);

  const { data: leads = [], isLoading } = useQuery({
    queryKey: ["leads-list"],
    queryFn: async () => {
      const { data } = await supabase
        .from("leads")
        .select("id, client_name, phone, email, city, client_type, property_value, desired_credit, status, broker_id, created_at, brokers(full_name)")
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const filtered = leads.filter((l) => {
    const matchSearch = !search || l.client_name?.toLowerCase().includes(search.toLowerCase()) || l.email?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === "all" || l.status === statusFilter;
    return matchSearch && matchStatus;
  });

  return (
    <PageContainer>
      <PageHeader title="Leads" description={`${filtered.length} leads encontrados`}
        actions={
          <Button onClick={() => setNewOpen(true)} className="gradient-primary text-primary-foreground shadow-elegant">
            <Plus className="h-4 w-4 mr-2" /> Novo Lead
          </Button>
        }
      />
      <NewLeadDialog open={newOpen} onOpenChange={setNewOpen} />

      <Card className="p-4 mb-4 border-border/60 shadow-card">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome ou e-mail..." className="pl-9" />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full md:w-64"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os status</SelectItem>
              {STATUS_ORDER.map((s) => (
                <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Card>

      <Card className="border-border/60 shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60">
              <tr className="text-xs uppercase tracking-wider text-muted-foreground">
                <th className="text-left py-3 px-4 font-semibold">Cliente</th>
                <th className="text-left py-3 px-4 font-semibold">Tipo</th>
                <th className="text-left py-3 px-4 font-semibold">Cidade</th>
                <th className="text-right py-3 px-4 font-semibold">Imóvel</th>
                <th className="text-right py-3 px-4 font-semibold">Crédito</th>
                <th className="text-left py-3 px-4 font-semibold">Corretor</th>
                <th className="text-left py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4"></th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr><td colSpan={8} className="py-12 text-center text-muted-foreground">Carregando...</td></tr>
              )}
              {!isLoading && filtered.length === 0 && (
                <tr><td colSpan={8} className="py-12 text-center text-muted-foreground">Nenhum lead encontrado</td></tr>
              )}
              {filtered.map((l) => (
                <tr key={l.id} className="border-b last:border-0 hover:bg-accent/40 transition-colors">
                  <td className="py-3 px-4">
                    <div className="font-medium">{l.client_name}</div>
                    <div className="text-xs text-muted-foreground">{l.email}</div>
                  </td>
                  <td className="py-3 px-4">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${l.client_type === "PJ" ? "bg-primary/10 text-primary" : "bg-gold/15 text-gold"}`}>
                      {l.client_type}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-muted-foreground">{l.city}</td>
                  <td className="py-3 px-4 text-right">{fmtBRL(l.property_value)}</td>
                  <td className="py-3 px-4 text-right font-semibold text-primary">{fmtBRL(l.desired_credit)}</td>
                  <td className="py-3 px-4 text-muted-foreground">
                    {l.brokers?.full_name ?? "—"}
                  </td>
                  <td className="py-3 px-4"><StatusBadge status={l.status} /></td>
                  <td className="py-3 px-4 text-right">
                    <Link to="/leads/$id" params={{ id: l.id }}>
                      <Button size="sm" variant="ghost"><Eye className="h-4 w-4" /></Button>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </PageContainer>
  );
}
