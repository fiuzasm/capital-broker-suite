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
      <aside className="w-64 gradient-sidebar text-sidebar-foreground flex flex-col border-r border-sidebar-border/50 relative">
        {/* Hairline gold à direita */}
        <div className="absolute inset-y-0 right-0 w-px bg-gradient-to-b from-transparent via-gold/15 to-transparent" aria-hidden />

        {/* Brand */}
        <div className="px-6 pt-7 pb-6">
          <Link to="/dashboard" className="flex flex-col gap-2.5 group">
            <BrandLogo variant="light" className="h-7 group-hover:opacity-90 transition-opacity origin-left" />
            <div className="text-[9.5px] text-gold/80 tracking-[0.32em] uppercase font-semibold pl-px">
              CRM · Private Banking
            </div>
          </Link>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto px-3 pb-4 scrollbar-refined">
          <div className="px-3 pb-2 text-[10px] uppercase tracking-[0.18em] text-sidebar-foreground/40 font-semibold">
            Operação
          </div>
          <div className="space-y-px">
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
                    "relative flex items-center gap-3 px-3 py-2 rounded-md text-[13px] font-medium transition-colors group",
                    active
                      ? "bg-white/[0.06] text-white"
                      : "text-sidebar-foreground/70 hover:bg-white/[0.035] hover:text-white",
                  )}
                >
                  {active && (
                    <span className="absolute left-0 top-2 bottom-2 w-[2px] rounded-r-full bg-gold" aria-hidden />
                  )}
                  <Icon className={cn("h-[15px] w-[15px] flex-shrink-0 transition-colors", active ? "text-gold" : "text-sidebar-foreground/55 group-hover:text-sidebar-foreground/85")} strokeWidth={1.75} />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        {/* User */}
        <div className="p-3 border-t border-white/[0.06]">
          <div className="flex items-center gap-3 px-2.5 py-2 mb-1 rounded-md">
            <div className="h-8 w-8 rounded-full bg-gold/15 ring-1 ring-gold/30 flex items-center justify-center text-gold font-semibold text-[13px] flex-shrink-0">
              {(user.email?.[0] ?? "?").toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-medium truncate text-white/95">{user.email}</div>
              <div className="text-[9.5px] uppercase tracking-[0.18em] text-gold/85 mt-0.5 font-semibold">{role}</div>
            </div>
          </div>
          <Button onClick={signOut} variant="ghost" size="sm" className="w-full justify-start text-sidebar-foreground/65 hover:bg-white/[0.05] hover:text-white text-[13px] font-medium h-8">
            <LogOut className="h-3.5 w-3.5 mr-2" strokeWidth={1.75} /> Sair
          </Button>
        </div>
      </aside>

      <main className="flex-1 overflow-auto scrollbar-refined">
        <Outlet />
      </main>
    </div>
  );
}