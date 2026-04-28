import { Outlet, createFileRoute, Link, useRouterState, useNavigate, redirect } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  LayoutDashboard, Users, UserCog, KanbanSquare, FileText,
  MessageSquare, DollarSign, BarChart3, Settings, LogOut, ShieldCheck,
  AlertTriangle, CheckSquare, Building2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app")({
  beforeLoad: async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw redirect({ to: "/login" });
    // Bloqueia se a conta não estiver aprovada
    const { data: profile } = await supabase
      .from("profiles")
      .select("approval_status")
      .eq("id", session.user.id)
      .maybeSingle();
    if (profile && profile.approval_status !== "approved") {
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
      <aside className="w-64 bg-sidebar text-sidebar-foreground flex flex-col border-r border-sidebar-border">
        <div className="p-6 border-b border-sidebar-border">
          <Link to="/dashboard" className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg gradient-gold flex items-center justify-center font-bold text-gold-foreground shadow-gold">FC</div>
            <div>
              <div className="font-bold leading-tight">Ferreira Costa</div>
              <div className="text-[10px] text-gold tracking-[0.2em] uppercase">Capital · CRM</div>
            </div>
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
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
                  "flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-all",
                  active
                    ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-gold"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                )}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-sidebar-border">
          <div className="px-3 py-2 mb-2">
            <div className="text-sm font-medium truncate">{user.email}</div>
            <div className="text-[10px] uppercase tracking-wider text-gold mt-0.5">{role}</div>
          </div>
          <Button onClick={signOut} variant="ghost" className="w-full justify-start text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground">
            <LogOut className="h-4 w-4 mr-2" /> Sair
          </Button>
        </div>
      </aside>

      <main className="flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}