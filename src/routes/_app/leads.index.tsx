import { ScrollRegion } from "@/components/ui/scroll-region";
import { leadProducts } from "@/lib/legacy-credit/lead-operation-fields";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { QueryFeedback } from "@/components/QueryFeedback";
import { assertQuery } from "@/lib/query-failure";
import type { Tables } from "@/integrations/supabase/types";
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
const loadLeadDialog = () => import("@/components/NewLeadDialog");
const NewLeadDialog = lazy(() =>
  loadLeadDialog().then((module) => ({ default: module.NewLeadDialog })),
);

export const Route = createFileRoute("/_app/leads/")({ component: LeadsPage });

type LeadRow = Pick<
  Tables<"leads">,
  | "id"
  | "client_name"
  | "email"
  | "city"
  | "client_type"
  | "property_value"
  | "desired_credit"
  | "status"
  | "origin"
> & {
  product_name: string | null;
  broker_name: string | null;
};

type LeadPage = { total: number; rows: LeadRow[] };

function LeadsPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [productFilter, setProductFilter] = useState("all");
  const [clientFilter, setClientFilter] = useState("all");
  const [assetFilter, setAssetFilter] = useState("all");
  const [sort, setSort] = useState("recent");

  const { user } = useAuth();
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(0);
  const pageSize = 50;
  const waitingForSearch = term !== search.trim();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setTerm(search.trim());
      setPage(0);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  function changeFilter(setter: (value: string) => void) {
    return (value: string) => {
      setter(value);
      setPage(0);
    };
  }

  const list = useQuery({
    retry: false,
    networkMode: "always",
    queryKey: [
      "leads-list",
      user?.id,
      term,
      statusFilter,
      productFilter,
      clientFilter,
      assetFilter,
      sort,
      page,
    ],
    enabled: !waitingForSearch,
    queryFn: async ({ signal }) => {
      return assertQuery(
        await supabase
          .rpc("search_operational_leads", {
            p_term: term,
            p_status: statusFilter,
            p_product: productFilter,
            p_client_type: clientFilter,
            p_asset: assetFilter,
            p_sort: sort,
            p_page: page,
          })
          .abortSignal(signal)
          .retry(false),
      ) as LeadPage;
    },
  });
  const result = waitingForSearch || list.isError ? undefined : list.data;
  const lastPage = Math.max(0, Math.ceil((result?.total ?? 0) / pageSize) - 1);
  useEffect(() => {
    if (result && page > lastPage) setPage(lastPage);
  }, [result, page, lastPage]);

  return (
    <PageContainer>
      <PageHeader
        title="Leads"
        description={result ? `${result.total} leads encontrados` : undefined}
        actions={
          <div className="flex flex-wrap gap-2">
            <LeadImport />
            <NewLeadAction />
          </div>
        }
      />

      <Card className="p-4 mb-4 border-border/60 shadow-card">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              maxLength={160}
              aria-label="Buscar leads"
              placeholder="Nome, e-mail, telefone ou cidade"
              className="pl-9"
            />
          </div>
          <Select value={statusFilter} onValueChange={changeFilter(setStatusFilter)}>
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
          <Select value={productFilter} onValueChange={changeFilter(setProductFilter)}>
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
          <Select value={clientFilter} onValueChange={changeFilter(setClientFilter)}>
            <SelectTrigger aria-label="Tipo de cliente">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">PF e PJ</SelectItem>
              <SelectItem value="PF">Pessoa física</SelectItem>
              <SelectItem value="PJ">Pessoa jurídica</SelectItem>
            </SelectContent>
          </Select>
          <Select value={assetFilter} onValueChange={changeFilter(setAssetFilter)}>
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
          <Select value={sort} onValueChange={changeFilter(setSort)}>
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

      <div className="lg:hidden">
        {!result ? (
          <QueryFeedback
            error={waitingForSearch ? undefined : list.error}
            onRetry={() => void list.refetch()}
          />
        ) : result.total === 0 ? (
          <p className="py-8 text-center text-muted-foreground">Nenhum lead encontrado</p>
        ) : (
          <ul className="space-y-3">
            {result.rows.map((lead) => (
              <li key={lead.id}>
                <Card className="space-y-2 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      to="/leads/$id"
                      params={{ id: lead.id }}
                      className="min-w-0 wrap-anywhere py-2 font-semibold underline decoration-gold underline-offset-4"
                    >
                      {lead.client_name}
                    </Link>
                    {lead.origin === "rascunho" ? (
                      <span className="text-sm">Rascunho</span>
                    ) : (
                      <StatusBadge status={lead.status} />
                    )}
                  </div>
                  <p className="text-xs wrap-anywhere text-muted-foreground">
                    {[lead.email, lead.city, lead.client_type].filter(Boolean).join(" · ")}
                  </p>
                  <dl className="grid grid-cols-2 gap-2 text-sm">
                    <div className="col-span-2">
                      <dt className="text-xs text-muted-foreground">Produto</dt>
                      <dd>{lead.product_name ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Imóvel</dt>
                      <dd>{fmtBRL(lead.property_value)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Crédito solicitado</dt>
                      <dd className="font-semibold">{fmtBRL(lead.desired_credit)}</dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-xs text-muted-foreground">Corretor</dt>
                      <dd>{lead.broker_name ?? "—"}</dd>
                    </div>
                  </dl>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Card className="hidden overflow-hidden border-border/60 shadow-card lg:block">
        <ScrollRegion label="Tabela de leads">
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
              {!result && (
                <tr>
                  <td colSpan={9}>
                    <QueryFeedback
                      error={waitingForSearch ? undefined : list.error}
                      onRetry={() => void list.refetch()}
                    />
                  </td>
                </tr>
              )}
              {result?.total === 0 && (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-muted-foreground">
                    Nenhum lead encontrado
                  </td>
                </tr>
              )}
              {result?.rows.map((l) => (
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
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${l.client_type === "PJ" ? "bg-primary/10 text-primary" : "bg-gold/15 text-gold-text"}`}
                    >
                      {l.client_type}
                    </span>
                  </td>
                  <td className="py-3 px-4">{l.product_name ?? "—"}</td>
                  <td className="py-3 px-4 text-muted-foreground">{l.city}</td>
                  <td className="py-3 px-4 text-right">{fmtBRL(l.property_value)}</td>
                  <td className="py-3 px-4 text-right font-semibold text-primary">
                    {fmtBRL(l.desired_credit)}
                  </td>
                  <td className="py-3 px-4 text-muted-foreground">{l.broker_name ?? "—"}</td>
                  <td className="py-3 px-4">
                    {l.origin === "rascunho" ? "Rascunho" : <StatusBadge status={l.status} />}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <Button size="sm" variant="ghost" asChild>
                      <Link
                        to="/leads/$id"
                        params={{ id: l.id }}
                        aria-label={`Abrir ficha de ${l.client_name}`}
                      >
                        <Eye className="h-4 w-4" />
                      </Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </Card>
      {result && lastPage > 0 && (
        <nav
          aria-label="Páginas de leads"
          className="mt-4 flex flex-wrap items-center justify-between gap-2"
        >
          <span className="text-sm text-muted-foreground">
            Página {page + 1} de {lastPage + 1}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>
              Anterior
            </Button>
            <Button variant="outline" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>
              Próxima
            </Button>
          </div>
        </nav>
      )}
    </PageContainer>
  );
}

function NewLeadAction() {
  const [open, setOpen] = useState(false);
  const [requested, setRequested] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const warm = () => {
    void loadLeadDialog().catch(() => {});
  };

  return (
    <>
      <Button
        ref={trigger}
        onFocus={warm}
        onPointerEnter={warm}
        aria-haspopup="dialog"
        className="gradient-primary text-primary-foreground shadow-elegant"
        onClick={() => {
          setRequested(true);
          setOpen(true);
        }}
      >
        <Plus className="h-4 w-4" /> Novo Lead
      </Button>
      {requested && (
        <Suspense
          fallback={
            <p role="status" className="sr-only">
              Carregando formulário…
            </p>
          }
        >
          <NewLeadDialog
            open={open}
            onOpenChange={setOpen}
            returnFocus={() => trigger.current?.focus()}
          />
        </Suspense>
      )}
    </>
  );
}
