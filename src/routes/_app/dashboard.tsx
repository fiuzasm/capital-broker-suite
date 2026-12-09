import { ScrollRegion } from "@/components/ui/scroll-region";
import { readAllRows } from "@/lib/read-all-rows";
import { assertQuery } from "@/lib/query-failure";
import { QueryFeedback } from "@/components/QueryFeedback";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { fmtBRL, fmtNumber } from "@/lib/format";
import { STATUS_LABELS, STATUS_ORDER } from "@/lib/format";
import {
  Users,
  UserPlus,
  FileSearch,
  FileWarning,
  CheckCircle2,
  XCircle,
  Banknote,
  TrendingUp,
  Trophy,
  Target,
  Clock,
  ArrowRight,
} from "lucide-react";

export const Route = createFileRoute("/_app/dashboard")({ component: Dashboard });

function Dashboard() {
  const { role, loading } = useAuth();
  if (loading) {
    return (
      <PageContainer>
        <div className="text-center py-20 text-muted-foreground">Carregando...</div>
      </PageContainer>
    );
  }
  if (role === "corretor") return <BrokerDashboard />;
  return <ManagerDashboard />;
}

/* ========================================================================
   DASHBOARD ADMIN / GERENTE — visão consolidada da operação
   ======================================================================== */
function ManagerDashboard() {
  const totals = useQuery({
    retry: false,
    networkMode: "always",
    queryKey: ["dashboard-totals"],
    queryFn: async ({ signal }) => {
      const [leads, brokers, commissions, pendingDocs] = await Promise.all([
        readAllRows((after, limit) => {
          const query = supabase
            .from("leads")
            .select("id,status,desired_credit,broker_id,created_at");
          return (after ? query.gt("id", after) : query)
            .order("id")
            .limit(limit)
            .abortSignal(signal)
            .retry(false);
        }),
        readAllRows((after, limit) => {
          const query = supabase
            .from("brokers")
            .select("id,full_name,city,status,commission_percent");
          return (after ? query.gt("id", after) : query)
            .order("id")
            .limit(limit)
            .abortSignal(signal)
            .retry(false);
        }),
        readAllRows((after, limit) => {
          const query = supabase.from("commissions").select("id,broker_id,amount,status");
          return (after ? query.gt("id", after) : query)
            .order("id")
            .limit(limit)
            .abortSignal(signal)
            .retry(false);
        }),
        (async () => {
          const result = await supabase
            .from("documents")
            .select("id", { count: "exact", head: true })
            .eq("doc_status", "pendente")
            .abortSignal(signal)
            .retry(false);
          assertQuery(result);
          return result.count;
        })(),
      ]);
      return { leads, brokers, commissions, pendingDocs: pendingDocs ?? 0 };
    },
  });
  if (totals.isError || totals.isPending)
    return (
      <PageContainer>
        <PageHeader title="Dashboard" />
        <QueryFeedback error={totals.error} onRetry={() => void totals.refetch()} />
      </PageContainer>
    );
  const { leads, brokers, commissions, pendingDocs } = totals.data;

  const total = leads.length;
  const novos = leads.filter((l) => l.status === "novo_lead").length;
  const analise = leads.filter((l) =>
    ["em_analise_interna", "defesa_enviada_banco"].includes(l.status),
  ).length;
  const aprovadas = leads.filter((l) =>
    ["aprovado", "contrato_emitido", "pago"].includes(l.status),
  ).length;
  const reprovadas = leads.filter((l) => l.status === "reprovado").length;
  const volume = leads.reduce((s, l) => s + Number(l.desired_credit || 0), 0);
  const comissaoTotal = commissions.reduce((s, c) => s + Number(c.amount || 0), 0);

  const ranking = brokers
    .map((b) => {
      const blLeads = leads.filter((l) => l.broker_id === b.id);
      const aprov = blLeads.filter((l) =>
        ["aprovado", "contrato_emitido", "pago"].includes(l.status),
      ).length;
      const com = commissions
        .filter((c) => c.broker_id === b.id)
        .reduce((s, c) => s + Number(c.amount || 0), 0);
      return { ...b, leadsCount: blLeads.length, approved: aprov, commission: com };
    })
    .sort((a, b) => b.commission - a.commission)
    .slice(0, 6);

  return (
    <PageContainer>
      <PageHeader title="Dashboard" description="Visão geral da operação Ferreira Costa Capital" />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <StatCard label="Total de leads" value={fmtNumber(total)} icon={Users} accent="primary" />
        <StatCard
          label="Leads novos"
          value={fmtNumber(novos)}
          icon={UserPlus}
          accent="gold"
          highlight
        />
        <StatCard
          label="Em análise"
          value={fmtNumber(analise)}
          icon={FileSearch}
          accent="primary"
        />
        <StatCard
          label="Docs pendentes"
          value={fmtNumber(pendingDocs)}
          icon={FileWarning}
          accent="warning"
        />
        <StatCard
          label="Aprovadas"
          value={fmtNumber(aprovadas)}
          icon={CheckCircle2}
          accent="success"
        />
        <StatCard
          label="Reprovadas"
          value={fmtNumber(reprovadas)}
          icon={XCircle}
          accent="destructive"
        />
        <StatCard
          label="Volume solicitado"
          value={fmtBRL(volume)}
          wideValue
          icon={Banknote}
          accent="primary"
          hint="Total em propostas"
        />
        <StatCard
          label="Comissão prevista"
          value={fmtBRL(comissaoTotal)}
          wideValue
          icon={TrendingUp}
          accent="gold"
          hint="Pipeline aprovado+"
          highlight
        />
      </div>

      <Card className="p-6 shadow-card border-border/60">
        <div className="flex items-center justify-between mb-5">
          <div>
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-gold-text" />
              <h2 className="text-lg font-bold text-primary">Ranking de Corretores</h2>
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              Por comissão gerada (aprovadas e pagas)
            </p>
          </div>
        </div>

        <ScrollRegion label="Ranking de corretores">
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
                <tr
                  key={b.id}
                  className="border-b last:border-0 hover:bg-accent/40 transition-colors"
                >
                  <td className="py-3 px-2">
                    <span
                      className={`inline-flex items-center justify-center h-7 w-7 rounded-full text-xs font-bold ${
                        i === 0
                          ? "gradient-gold text-gold-foreground shadow-gold"
                          : i === 1
                            ? "bg-secondary text-secondary-foreground"
                            : i === 2
                              ? "bg-amber-100 text-amber-800"
                              : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {i + 1}
                    </span>
                  </td>
                  <td className="py-3 px-2 font-medium">{b.full_name}</td>
                  <td className="py-3 px-2 text-muted-foreground">{b.city}</td>
                  <td className="py-3 px-2 text-right">{b.leadsCount}</td>
                  <td className="py-3 px-2 text-right text-success-text font-semibold">
                    {b.approved}
                  </td>
                  <td className="py-3 px-2 text-right font-bold text-primary">
                    {fmtBRL(b.commission)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </Card>
    </PageContainer>
  );
}

/* ========================================================================
   DASHBOARD CORRETOR — "meus números"
   Filtra leads por brokers.user_id = auth.uid() (RLS já aplica isso)
   ======================================================================== */
function BrokerDashboard() {
  const { user } = useAuth();

  const summary = useQuery({
    retry: false,
    networkMode: "always",
    queryKey: ["broker-dashboard", user?.id],
    enabled: !!user,
    queryFn: async ({ signal }) => {
      if (!user) throw new Error("Sessão indisponível");
      const [myBroker, leads, tasks] = await Promise.all([
        supabase
          .from("brokers")
          .select("id, full_name, commission_percent")
          .eq("user_id", user.id)
          .abortSignal(signal)
          .retry(false)
          .maybeSingle()
          .then(assertQuery),
        readAllRows((after, limit) => {
          const query = supabase
            .from("leads")
            .select("id, client_name, status, desired_credit, created_at, last_stage_change_at");
          return (after ? query.gt("id", after) : query)
            .order("id")
            .limit(limit)
            .abortSignal(signal)
            .retry(false);
        }),
        supabase
          .from("tasks")
          .select("id, title, due_at, status, lead_id")
          .eq("assigned_to", user.id)
          .neq("status", "concluida")
          .order("due_at", { ascending: true, nullsFirst: false })
          .order("id")
          .limit(8)
          .abortSignal(signal)
          .retry(false)
          .then(assertQuery),
      ]);
      const commissions = myBroker
        ? await readAllRows((after, limit) => {
            const query = supabase
              .from("commissions")
              .select("id, amount, status, paid_at, created_at")
              .eq("broker_id", myBroker.id);
            return (after ? query.gt("id", after) : query)
              .order("id")
              .limit(limit)
              .abortSignal(signal)
              .retry(false);
          })
        : [];
      leads.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
      return { myBroker, leads, commissions, tasks: tasks ?? [] };
    },
  });
  if (summary.isError || summary.isPending)
    return (
      <PageContainer>
        <PageHeader title="Dashboard" />
        <QueryFeedback error={summary.error} onRetry={() => void summary.refetch()} />
      </PageContainer>
    );
  const { myBroker, leads, commissions, tasks } = summary.data;

  const total = leads.length;
  const novos = leads.filter((l) => l.status === "novo_lead").length;
  const aprovadas = leads.filter((l) =>
    ["aprovado", "contrato_emitido", "pago"].includes(l.status),
  );
  const aprovadasCount = aprovadas.length;
  const reprovadas = leads.filter((l) => l.status === "reprovado").length;
  const conversao = total > 0 ? (aprovadasCount / total) * 100 : 0;

  const volumeTotal = leads.reduce((s, l) => s + Number(l.desired_credit || 0), 0);
  const volumeAprovado = aprovadas.reduce((s, l) => s + Number(l.desired_credit || 0), 0);

  const comissaoPrevista = commissions.reduce((s, c) => s + Number(c.amount || 0), 0);
  const comissaoPaga = commissions
    .filter((c) => c.status === "paga")
    .reduce((s, c) => s + Number(c.amount || 0), 0);

  // Funil
  const funil = STATUS_ORDER.map((s) => ({
    status: s,
    label: STATUS_LABELS[s],
    count: leads.filter((l) => l.status === s).length,
  })).filter((x) => x.count > 0);

  const recentes = leads.slice(0, 6);

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Meu desempenho"
        title={myBroker?.full_name ? `Olá, ${myBroker.full_name.split(" ")[0]}` : "Meus números"}
        description="Acompanhe seus leads, conversão e comissão prevista em tempo real."
        actions={
          <Link to="/leads">
            <Button>
              Ver meus leads <ArrowRight className="h-4 w-4 ml-1" />
            </Button>
          </Link>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <StatCard label="Meus leads" value={fmtNumber(total)} icon={Users} accent="primary" />
        <StatCard label="Novos" value={fmtNumber(novos)} icon={UserPlus} accent="gold" highlight />
        <StatCard
          label="Aprovadas"
          value={fmtNumber(aprovadasCount)}
          icon={CheckCircle2}
          accent="success"
        />
        <StatCard
          label="Reprovadas"
          value={fmtNumber(reprovadas)}
          icon={XCircle}
          accent="destructive"
        />
        <StatCard
          label="Conversão"
          value={`${conversao.toFixed(1)}%`}
          icon={Target}
          accent="primary"
          hint={`${aprovadasCount} de ${total}`}
        />
        <StatCard
          label="Volume solicitado"
          value={fmtBRL(volumeTotal)}
          wideValue
          icon={Banknote}
          accent="primary"
        />
        <StatCard
          label="Volume aprovado"
          value={fmtBRL(volumeAprovado)}
          wideValue
          icon={TrendingUp}
          accent="success"
        />
        <StatCard
          label="Comissão prevista"
          value={fmtBRL(comissaoPrevista)}
          wideValue
          icon={Trophy}
          accent="gold"
          highlight
          hint={comissaoPaga > 0 ? `${fmtBRL(comissaoPaga)} já paga` : undefined}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Meu funil */}
        <Card className="p-6 shadow-card border-border/60 lg:col-span-2">
          <div className="flex items-center gap-2 mb-4">
            <FileSearch className="h-4 w-4 text-primary" />
            <h2 className="font-bold text-primary">Meu funil</h2>
          </div>
          {funil.length === 0 ? (
            <div className="text-sm text-muted-foreground py-6 text-center">
              Você ainda não tem leads cadastrados.{" "}
              <Link to="/leads" className="text-gold-text hover:underline">
                Criar primeiro lead
              </Link>
              .
            </div>
          ) : (
            <div className="space-y-2.5">
              {funil.map((f) => {
                const pct = total > 0 ? (f.count / total) * 100 : 0;
                return (
                  <div key={f.status}>
                    <div className="flex items-center justify-between text-[13px] mb-1">
                      <span className="font-medium">{f.label}</span>
                      <span className="text-muted-foreground tabular-nums">
                        {f.count} · {pct.toFixed(0)}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full gradient-gold rounded-full"
                        style={{ width: `${Math.max(pct, 2)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Minhas tarefas */}
        <Card className="p-6 shadow-card border-border/60">
          <div className="flex items-center gap-2 mb-4">
            <Clock className="h-4 w-4 text-primary" />
            <h2 className="font-bold text-primary">Minhas tarefas</h2>
          </div>
          {tasks.length === 0 ? (
            <div className="text-sm text-muted-foreground py-4 text-center">
              Nenhuma tarefa pendente. 🎉
            </div>
          ) : (
            <ul className="space-y-2.5">
              {tasks.map((t) => (
                <li key={t.id} className="text-sm border-l-2 border-gold/60 pl-3 py-1">
                  {t.lead_id ? (
                    <Link
                      to="/leads/$id"
                      params={{ id: t.lead_id }}
                      className="font-medium hover:underline"
                    >
                      {t.title}
                    </Link>
                  ) : (
                    <span className="font-medium">{t.title}</span>
                  )}
                  {t.due_at && (
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      Vence em {new Date(t.due_at).toLocaleDateString("pt-BR")}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Leads recentes */}
      <Card className="p-6 shadow-card border-border/60 mt-4">
        <h2 className="font-bold text-primary mb-4">Leads recentes</h2>
        {recentes.length === 0 ? (
          <div className="text-sm text-muted-foreground py-4 text-center">Nenhum lead ainda.</div>
        ) : (
          <ScrollRegion label="Leads recentes">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-xs uppercase text-muted-foreground tracking-wider">
                  <th className="text-left py-2 font-semibold">Cliente</th>
                  <th className="text-left py-2 font-semibold">Status</th>
                  <th className="text-right py-2 font-semibold">Valor</th>
                  <th className="text-right py-2 font-semibold">Criado</th>
                </tr>
              </thead>
              <tbody>
                {recentes.map((l) => (
                  <tr key={l.id} className="border-b last:border-0 hover:bg-accent/40">
                    <td className="py-2 font-medium">
                      <Link to="/leads/$id" params={{ id: l.id }} className="hover:underline">
                        {l.client_name}
                      </Link>
                    </td>
                    <td className="py-2 text-muted-foreground">
                      {STATUS_LABELS[l.status as keyof typeof STATUS_LABELS] ?? l.status}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {fmtBRL(l.desired_credit ?? 0)}
                    </td>
                    <td className="py-2 text-right text-muted-foreground tabular-nums">
                      {new Date(l.created_at).toLocaleDateString("pt-BR")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        )}
      </Card>
    </PageContainer>
  );
}
