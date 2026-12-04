import { leadOperation, leadProducts } from "@/lib/legacy-credit/lead-operation-fields";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { STATUS_LABELS, STATUS_ORDER } from "@/lib/format";
import { LeadImport } from "@/components/LeadImport";
import { NewLeadDialog } from "@/components/NewLeadDialog";

export const Route = createFileRoute("/_app/leads/")({ component: LeadsPage });

function LeadsPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [productFilter, setProductFilter] = useState("all");
  const [clientFilter, setClientFilter] = useState("all");
  const [assetFilter, setAssetFilter] = useState("all");
  const [sort, setSort] = useState("recent");
  const [newOpen, setNewOpen] = useState(false);

  const {
    data: leads = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["leads-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leads")
        .select(
          "id, client_name, phone, email, city, client_type, property_value, desired_credit, status, broker_id, created_at, operation_type, public_has_property, origin, products(name), brokers(full_name)",
        )
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const term = search.trim().toLocaleLowerCase("pt-BR");
  const filtered = leads
    .filter((lead) => {
      const product =
        leadOperation(lead.operation_type) ??
        Object.entries(leadProducts).find(([, label]) => label === lead.products?.name)?.[0];
      const textMatches = [lead.client_name, lead.email, lead.phone, lead.city].some((value) =>
        value?.toLocaleLowerCase("pt-BR").includes(term),
      );
      const property = lead.public_has_property?.toLowerCase() ?? "";
      const asset =
        property.includes("outra") || property.includes("terceiro")
          ? "third-party"
          : ["nao", "não"].includes(property)
            ? "no"
            : property === "sim" || Number(lead.property_value) > 0
              ? "yes"
              : "unknown";
      return (
        (!term || textMatches) &&
        (statusFilter === "all" ||
          (lead.origin === "rascunho" ? "rascunho" : lead.status) === statusFilter) &&
        (productFilter === "all" || product === productFilter) &&
        (clientFilter === "all" || lead.client_type === clientFilter) &&
        (assetFilter === "all" || asset === assetFilter)
      );
    })
    .sort((a, b) => {
      if (sort === "amount") return Number(b.desired_credit) - Number(a.desired_credit);
      return sort === "oldest" ? a.created_at.localeCompare(b.created_at) : 0;
    });

  return (
    <PageContainer>
      <PageHeader
        title="Leads"
        description={`${filtered.length} leads encontrados`}
        actions={
          <div className="flex flex-wrap gap-2">
            <LeadImport />
            <Button
              onClick={() => setNewOpen(true)}
              className="gradient-primary text-primary-foreground shadow-elegant"
            >
              <Plus className="h-4 w-4 mr-2" /> Novo Lead
            </Button>
          </div>
        }
      />
      <NewLeadDialog open={newOpen} onOpenChange={setNewOpen} />

      <Card className="p-4 mb-4 border-border/60 shadow-card">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Buscar leads"
              placeholder="Nome, e-mail, telefone ou cidade"
              className="pl-9"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger aria-label="Status" className="w-full md:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os status</SelectItem>
              <SelectItem value="rascunho">Rascunho</SelectItem>
              {STATUS_ORDER.map((s) => (
                <SelectItem key={s} value={s}>
                  {STATUS_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select value={productFilter} onValueChange={setProductFilter}>
            <SelectTrigger aria-label="Produto">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os produtos</SelectItem>
              {Object.entries(leadProducts).map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={clientFilter} onValueChange={setClientFilter}>
            <SelectTrigger aria-label="Tipo de cliente">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">PF e PJ</SelectItem>
              <SelectItem value="PF">Pessoa física</SelectItem>
              <SelectItem value="PJ">Pessoa jurídica</SelectItem>
            </SelectContent>
          </Select>
          <Select value={assetFilter} onValueChange={setAssetFilter}>
            <SelectTrigger aria-label="Imóvel">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Qualquer situação de imóvel</SelectItem>
              <SelectItem value="yes">Com imóvel informado</SelectItem>
              <SelectItem value="no">Sem imóvel</SelectItem>
              <SelectItem value="third-party">Imóvel em nome de terceiro</SelectItem>
              <SelectItem value="unknown">Imóvel não informado</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={setSort}>
            <SelectTrigger aria-label="Ordenação">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="recent">Mais recentes</SelectItem>
              <SelectItem value="oldest">Mais antigos</SelectItem>
              <SelectItem value="amount">Maior crédito solicitado</SelectItem>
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
                <th className="text-left py-3 px-4 font-semibold">Produto</th>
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
                <tr>
                  <td colSpan={9} className="py-12 text-center text-muted-foreground">
                    Carregando...
                  </td>
                </tr>
              )}
              {isError && (
                <tr>
                  <td colSpan={9} className="py-12 text-center" role="alert">
                    Não foi possível consultar os leads.
                  </td>
                </tr>
              )}
              {!isLoading && !isError && filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-muted-foreground">
                    Nenhum lead encontrado
                  </td>
                </tr>
              )}
              {filtered.map((l) => (
                <tr
                  key={l.id}
                  className="border-b last:border-0 hover:bg-accent/40 transition-colors"
                >
                  <td className="py-3 px-4">
                    <div className="font-medium">{l.client_name}</div>
                    <div className="text-xs text-muted-foreground">{l.email}</div>
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${l.client_type === "PJ" ? "bg-primary/10 text-primary" : "bg-gold/15 text-gold"}`}
                    >
                      {l.client_type}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    {productName(l.operation_type) ?? l.products?.name ?? "—"}
                  </td>
                  <td className="py-3 px-4 text-muted-foreground">{l.city}</td>
                  <td className="py-3 px-4 text-right">{fmtBRL(l.property_value)}</td>
                  <td className="py-3 px-4 text-right font-semibold text-primary">
                    {fmtBRL(l.desired_credit)}
                  </td>
                  <td className="py-3 px-4 text-muted-foreground">{l.brokers?.full_name ?? "—"}</td>
                  <td className="py-3 px-4">
                    {l.origin === "rascunho" ? "Rascunho" : <StatusBadge status={l.status} />}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <Link to="/leads/$id" params={{ id: l.id }}>
                      <Button size="sm" variant="ghost">
                        <Eye className="h-4 w-4" />
                      </Button>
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

function productName(operation: string | null) {
  const product = leadOperation(operation);
  return product && leadProducts[product];
}
