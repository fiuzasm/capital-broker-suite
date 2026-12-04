import {
  Outlet,
  createFileRoute,
  Link,
  useMatches,
  useLinkProps,
  useNavigate,
  redirect,
} from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  LayoutDashboard,
  Users,
  UserCog,
  KanbanSquare,
  BookOpen,
  DollarSign,
  BarChart3,
  Settings,
  LogOut,
  ShieldCheck,
  AlertTriangle,
  Building2,
  Calculator,
  Users2,
  BriefcaseBusiness,
  PanelLeftClose,
  PanelLeftOpen,
  FileText,
  Bell,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/BrandLogo";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { NotificationBell } from "@/components/NotificationBell";
import { ThemeToggle } from "@/components/ThemeToggle";
import { CommandPalette } from "@/components/CommandPalette";
import { OnboardingTour } from "@/components/OnboardingTour";
import { AccessLogger } from "@/components/AccessLogger";
import { Search } from "lucide-react";

const SIDEBAR_STORAGE_KEY = "fc.sidebar.collapsed";

export const Route = createFileRoute("/_app")({
  beforeLoad: async () => {
    // A sessão Supabase fica em localStorage; durante SSR não existe.
    // Só validamos no cliente para evitar redirect prematuro.
    if (typeof window === "undefined") return;
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) throw redirect({ to: "/login" });
    const { data: active, error } = await supabase.rpc("is_operational_user");
    if (error || active !== true) throw redirect({ to: "/login" });
  },
  component: AppLayout,
});

type NavItem = {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  admin?: boolean;
  adminOnly?: boolean;
  brokerOnly?: boolean;
  commercial?: boolean;
};
const NAV: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/commercial-leads", label: "Leads comerciais", icon: BriefcaseBusiness, commercial: true },
  {
    to: "/credit-opportunities",
    label: "Oportunidades de crédito",
    icon: BriefcaseBusiness,
    admin: true,
  },
  { to: "/leads", label: "Leads", icon: Users },
  { to: "/funnel", label: "Funil Kanban", icon: KanbanSquare },
  {
    to: "/admin/acessos-clientes",
    label: "Acessos de clientes",
    icon: ShieldCheck,
    adminOnly: true,
  },
  { to: "/admin/contratos", label: "Contratos e documentos", icon: FileText, adminOnly: true },
  { to: "/tasks", label: "Tarefas e prazos", icon: AlertTriangle, admin: true },
  { to: "/broker-prospects", label: "Prospecção de corretores", icon: UserCog, admin: true },
  { to: "/pending", label: "Central de Pendências", icon: AlertTriangle },
  { to: "/simulacao", label: "Simulação", icon: Calculator },
  { to: "/banks", label: "Bancos Parceiros", icon: Building2, admin: true },
  { to: "/brokers", label: "Corretores", icon: UserCog, admin: true },
  { to: "/team", label: "Minha equipe", icon: Users2, brokerOnly: true },
  { to: "/commissions", label: "Comissões", icon: DollarSign },
  { to: "/support", label: "Materiais de Apoio", icon: BookOpen },
  { to: "/reports", label: "Relatórios", icon: BarChart3, admin: true },
  { to: "/users", label: "Usuários & Acessos", icon: ShieldCheck, adminOnly: true },
  { to: "/settings/access-logs", label: "Auditoria & LGPD", icon: ShieldCheck, adminOnly: true },
  { to: "/settings", label: "Configurações", icon: Settings, admin: true },
  { to: "/settings/account", label: "Minha conta", icon: UserCog },
  { to: "/settings/notifications", label: "Notificações", icon: Bell },
];

function AppLayout() {
  const { user, role, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const commercialAccess = useQuery({
    queryKey: ["commercial-access", user?.id],
    enabled: role === "admin" || role === "gerente",
    queryFn: async () => {
      const { data, error } = await supabase.rpc("can_operate_commercial_leads");
      return !error && data === true;
    },
  });
  const leadDetail = useMatches({
    select: (matches) => matches.some((match) => match.routeId === "/_app/leads/$id"),
  });
  const brandLink = useLinkProps({ to: "/dashboard" });
  delete brandLink["aria-current"];

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "1" : "0");
    }
  }, [collapsed]);

  useEffect(() => {
    if (!loading && (!user || !role)) navigate({ to: "/login" });
  }, [loading, user, role, navigate]);

  if (loading || !user || !role) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground">
        Carregando...
      </div>
    );
  }

  const isAdminOrManager = role === "admin" || role === "gerente";

  return (
    <TooltipProvider delayDuration={200}>
      <div className="min-h-screen flex bg-background">
        <aside
          className={cn(
            "gradient-sidebar text-sidebar-foreground flex shrink-0 flex-col border-r border-sidebar-border relative transition-[width] duration-300 ease-out",
            collapsed ? "w-14 sm:w-16" : "w-14 sm:w-64",
          )}
        >
          <div
            className="absolute inset-y-0 right-0 w-px bg-gradient-to-b from-transparent via-gold/30 to-transparent"
            aria-hidden
          />

          {/* Toggle button — sempre visível, no canto superior direito */}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expandir menu" : "Minimizar menu"}
            className="absolute -right-3 top-7 z-20 h-6 w-6 rounded-full bg-card border border-border shadow-card hidden sm:flex items-center justify-center text-muted-foreground hover:text-foreground hover:border-gold/50 hover:shadow-elegant transition-all"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-3.5 w-3.5" strokeWidth={2} />
            ) : (
              <PanelLeftClose className="h-3.5 w-3.5" strokeWidth={2} />
            )}
          </button>

          {/* Brand */}
          <div
            className={cn("pt-7 pb-6 transition-all", collapsed ? "px-2 sm:px-3" : "px-2 sm:px-6")}
          >
            <a {...brandLink} className="flex flex-col gap-2.5 group">
              {collapsed ? (
                <BrandLogo variant="auto" className="mx-auto h-8 max-w-11" />
              ) : (
                <>
                  <BrandLogo
                    variant="auto"
                    className="h-7 w-full object-contain group-hover:opacity-80 transition-opacity origin-left sm:w-auto"
                  />
                  <div className="hidden text-[9.5px] text-muted-foreground tracking-[0.32em] uppercase font-semibold pl-px sm:block">
                    CRM · Private Banking
                  </div>
                </>
              )}
            </a>
          </div>

          {/* Nav */}
          <nav
            className={cn(
              "flex-1 overflow-y-auto pb-4 scrollbar-refined",
              collapsed ? "px-2" : "px-2 sm:px-3",
            )}
          >
            {!collapsed && (
              <div className="hidden px-3 pb-2 text-[10px] uppercase tracking-[0.18em] text-muted-foreground/70 font-semibold sm:block">
                Operação
              </div>
            )}
            <div className="space-y-px">
              {NAV.filter((i) => {
                if (i.commercial) return isAdminOrManager && commercialAccess.data === true;
                if (i.adminOnly) return role === "admin";
                if (i.admin) return isAdminOrManager;
                if (i.brokerOnly) return role === "corretor";
                return true;
              }).map((item) => {
                const detailActive = item.to === "/leads" && leadDetail;
                const Icon = item.icon;
                const linkEl = (
                  <Link
                    to={item.to}
                    aria-label={item.label}
                    aria-current={detailActive ? "page" : undefined}
                    activeOptions={{ exact: true, includeSearch: false }}
                    activeProps={{ className: "bg-gold/15 font-semibold text-foreground" }}
                    className={cn(
                      "relative flex items-center gap-3 rounded-md text-[13px] font-medium transition-colors group",
                      collapsed
                        ? "justify-center px-2 py-2.5"
                        : "justify-center px-2 py-2.5 sm:justify-start sm:px-3 sm:py-2",
                      "text-foreground/70 hover:bg-sidebar-accent/70 hover:text-foreground",
                      detailActive && "bg-gold/15 font-semibold text-foreground",
                    )}
                  >
                    <span
                      className="absolute inset-y-2 left-0 hidden w-0.5 rounded-r-full bg-gold group-aria-[current=page]:block"
                      aria-hidden
                    />
                    <Icon className="h-[15px] w-[15px] shrink-0" strokeWidth={1.75} />
                    {!collapsed && <span className="hidden truncate sm:inline">{item.label}</span>}
                  </Link>
                );

                if (collapsed) {
                  return (
                    <Tooltip key={item.to}>
                      <TooltipTrigger asChild>{linkEl}</TooltipTrigger>
                      <TooltipContent side="right" className="text-xs">
                        {item.label}
                      </TooltipContent>
                    </Tooltip>
                  );
                }
                return <div key={item.to}>{linkEl}</div>;
              })}
            </div>
          </nav>

          {/* User */}
          <div className={cn("border-t border-sidebar-border", collapsed ? "p-2" : "p-2 sm:p-3")}>
            {collapsed ? (
              <div className="flex flex-col items-center gap-1.5">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="h-8 w-8 rounded-full bg-gold/20 ring-1 ring-gold/40 flex items-center justify-center text-foreground font-semibold text-[13px] cursor-default">
                      {(user.email?.[0] ?? "?").toUpperCase()}
                    </div>
                  </TooltipTrigger>
                  <TooltipContent side="right" className="text-xs">
                    <div className="font-medium">{user.email}</div>
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">
                      {role}
                    </div>
                  </TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      onClick={signOut}
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
                    >
                      <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="right" className="text-xs">
                    Sair
                  </TooltipContent>
                </Tooltip>
              </div>
            ) : (
              <>
                <div className="hidden items-center gap-3 px-2.5 py-2 mb-1 rounded-md sm:flex">
                  <div className="h-8 w-8 rounded-full bg-gold/20 ring-1 ring-gold/40 flex items-center justify-center text-foreground font-semibold text-[13px] flex-shrink-0">
                    {(user.email?.[0] ?? "?").toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-medium truncate text-foreground">
                      {user.email}
                    </div>
                    <div className="text-[9.5px] uppercase tracking-[0.18em] text-muted-foreground mt-0.5 font-semibold">
                      {role}
                    </div>
                  </div>
                </div>
                <Button
                  onClick={signOut}
                  variant="ghost"
                  size="sm"
                  aria-label="Sair"
                  className="w-full justify-center sm:justify-start text-muted-foreground hover:bg-sidebar-accent hover:text-foreground text-[13px] font-medium h-8"
                >
                  <LogOut className="h-3.5 w-3.5 sm:mr-2" strokeWidth={1.75} />{" "}
                  <span className="hidden sm:inline">Sair</span>
                </Button>
              </>
            )}
          </div>
        </aside>

        <main className="min-w-0 flex-1 overflow-auto scrollbar-refined flex flex-col">
          <div className="sticky top-0 z-30 h-12 bg-background/85 backdrop-blur border-b border-border flex items-center justify-end px-4 gap-1">
            <CmdKHint />
            <ThemeToggle />
            <NotificationBell />
          </div>
          <div className="flex-1">
            <Outlet />
          </div>
        </main>
        <CommandPalette />
        <OnboardingTour />
        <AccessLogger />
      </div>
    </TooltipProvider>
  );
}

function CmdKHint() {
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform);
  const trigger = () => {
    const ev = new KeyboardEvent("keydown", {
      key: "k",
      metaKey: isMac,
      ctrlKey: !isMac,
      bubbles: true,
    });
    window.dispatchEvent(ev);
  };
  return (
    <button
      type="button"
      onClick={trigger}
      className="hidden md:inline-flex items-center gap-2 h-8 px-3 mr-1 rounded-md border border-border bg-background hover:bg-accent text-muted-foreground hover:text-foreground text-[12.5px] transition-colors"
      aria-label="Buscar"
    >
      <Search className="h-3.5 w-3.5" strokeWidth={1.75} />
      <span>Buscar</span>
      <kbd className="ml-1 hidden lg:inline-flex h-5 items-center gap-0.5 rounded border border-border bg-muted px-1.5 font-mono text-[10px] text-muted-foreground">
        {isMac ? "⌘" : "Ctrl"}K
      </kbd>
    </button>
  );
}
