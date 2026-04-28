import { Outlet, createFileRoute, Link, useRouterState, useNavigate, redirect } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  LayoutDashboard, Users, UserCog, KanbanSquare, FileText,
  MessageSquare, DollarSign, BarChart3, Settings, LogOut, ShieldCheck,
  AlertTriangle, CheckSquare, Building2, Calculator,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/BrandLogo";

export const Route = createFileRoute("/_app")({
  beforeLoad: async () => {
    // A sessão Supabase fica em localStorage; durante SSR não existe.
    // Só validamos no cliente para evitar redirect prematuro.
    if (typeof window === "undefined") return;
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw redirect({ to: "/login" });
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("approval_status")
      .eq("id", session.user.id)
      .maybeSingle();
    // Em caso de erro de rede, não deslogar — apenas seguir
    if (!error && profile && profile.approval_status !== "approved") {
      await supabase.auth.signOut();
      throw redirect({ to: "/login" });
    }
  },
  component: AppLayout,
});

type NavItem = { to: string; label: string; icon: typeof LayoutDashboard; admin?: boolean; adminOnly?: boolean };
const NAV: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/leads", label: "Leads", icon: Users },
  { to: "/funnel", label: "Funil Kanban", icon: KanbanSquare },
  { to: "/pending", label: "Central de Pendências", icon: AlertTriangle },
  { to: "/tasks", label: "Tarefas & Lembretes", icon: CheckSquare },
  { to: "/simulacao", label: "Simulação", icon: Calculator },
  { to: "/proposals", label: "Propostas", icon: FileText },
  { to: "/banks", label: "Bancos Parceiros", icon: Building2, admin: true },
  { to: "/brokers", label: "Corretores", icon: UserCog, admin: true },
  { to: "/commissions", label: "Comissões", icon: DollarSign },
  { to: "/messages", label: "Mensagens", icon: MessageSquare },
  { to: "/reports", label: "Relatórios", icon: BarChart3, admin: true },
  { to: "/users", label: "Usuários & Acessos", icon: ShieldCheck, adminOnly: true },
  { to: "/settings", label: "Configurações", icon: Settings, admin: true },
];

function AppLayout() {
  const { user, role, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/login" });
  }, [loading, user, navigate]);

  if (loading || !user) {
    return <div className="min-h-screen flex items-center justify-center text-muted-foreground">Carregando...</div>;
  }

  const isAdminOrManager = role === "admin" || role === "gerente";

  return (
    <div className="min-h-screen flex bg-background">
      <aside className="w-64 gradient-sidebar text-sidebar-foreground flex flex-col border-r border-sidebar-border relative">
        <div className="absolute inset-y-0 right-0 w-px bg-gradient-to-b from-transparent via-gold/20 to-transparent" aria-hidden />
        <div className="p-6 border-b border-sidebar-border/60">
          <Link to="/dashboard" className="flex items-center gap-3 group">
            <div className="h-11 w-11 rounded-xl gradient-gold flex items-center justify-center font-bold text-gold-foreground shadow-gold ring-1 ring-gold/40 group-hover:scale-105 transition-transform">FC</div>
            <div>
              <div className="font-bold leading-tight">Ferreira Costa</div>
              <div className="text-[10px] text-gold tracking-[0.2em] uppercase">Capital · CRM</div>
            </div>
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-0.5 scrollbar-refined">
          {NAV.filter((i) => {
            if (i.adminOnly) return role === "admin";
            if (i.admin) return isAdminOrManager;
            return true;
          }).map((item) => {
            const active = pathname === item.to || pathname.startsWith(item.to + "/");
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "relative flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all group",
                  active
                    ? "bg-sidebar-accent/80 text-white shadow-elegant"
                    : "text-sidebar-foreground/75 hover:bg-sidebar-accent/40 hover:text-white",
                )}
              >
                {active && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full gradient-gold shadow-gold" aria-hidden />
                )}
                <Icon className={cn("h-4 w-4 flex-shrink-0 transition-colors", active ? "text-gold" : "text-sidebar-foreground/60 group-hover:text-gold/80")} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-sidebar-border/60">
          <div className="flex items-center gap-3 px-3 py-2.5 mb-2 rounded-lg bg-sidebar-accent/30">
            <div className="h-9 w-9 rounded-full gradient-gold flex items-center justify-center text-gold-foreground font-bold text-sm flex-shrink-0 ring-2 ring-gold/30">
              {(user.email?.[0] ?? "?").toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium truncate text-white">{user.email}</div>
              <div className="text-[10px] uppercase tracking-[0.14em] text-gold mt-0.5 font-semibold">{role}</div>
            </div>
          </div>
          <Button onClick={signOut} variant="ghost" className="w-full justify-start text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-white">
            <LogOut className="h-4 w-4 mr-2" /> Sair
          </Button>
        </div>
      </aside>

      <main className="flex-1 overflow-auto scrollbar-refined">
        <Outlet />
      </main>
    </div>
  );
}