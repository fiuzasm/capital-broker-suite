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
import { lazy, Suspense, useEffect, useRef, useState } from "react";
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
  Menu,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/BrandLogo";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { NotificationBell } from "@/components/NotificationBell";
import { ThemeToggle } from "@/components/ThemeToggle";
import { OnboardingTour } from "@/components/OnboardingTour";
import { checkOperationalAccess } from "@/lib/operational-access";
import { AccessLogger } from "@/components/AccessLogger";
import { Search } from "lucide-react";

const loadSearch = () => import("@/components/CommandPalette");
const CommandPalette = lazy(() =>
  loadSearch().then((module) => ({ default: module.CommandPalette })),
);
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
    const { data: active, error } = await checkOperationalAccess(session.access_token);
    if (error || active !== true) throw redirect({ to: "/login" });
  },
  component: AppLayout,
});

const NAV_GROUPS = ["Operação", "Parcerias e crédito", "Administração", "Conta e ajuda"] as const;

type NavItem = {
  group: (typeof NAV_GROUPS)[number];
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  admin?: boolean;
  adminOnly?: boolean;
  brokerOnly?: boolean;
  commercial?: boolean;
};
const NAV: NavItem[] = [
  { to: "/dashboard", group: NAV_GROUPS[0], label: "Dashboard", icon: LayoutDashboard },
  {
    to: "/commercial-leads",
    group: NAV_GROUPS[0],
    label: "Leads comerciais",
    icon: BriefcaseBusiness,
    commercial: true,
  },
  {
    to: "/credit-opportunities",
    group: NAV_GROUPS[1],
    label: "Oportunidades de crédito",
    icon: BriefcaseBusiness,
    admin: true,
  },
  { to: "/leads", group: NAV_GROUPS[0], label: "Leads", icon: Users },
  { to: "/funnel", group: NAV_GROUPS[0], label: "Funil Kanban", icon: KanbanSquare },
  {
    to: "/admin/acessos-clientes",
    group: NAV_GROUPS[2],
    label: "Acessos de clientes",
    icon: ShieldCheck,
    adminOnly: true,
  },
  {
    to: "/admin/contratos",
    group: NAV_GROUPS[2],
    label: "Contratos e documentos",
    icon: FileText,
    adminOnly: true,
  },
  {
    to: "/tasks",
    group: NAV_GROUPS[0],
    label: "Tarefas e prazos",
    icon: AlertTriangle,
    admin: true,
  },
  {
    to: "/broker-prospects",
    group: NAV_GROUPS[1],
    label: "Prospecção de corretores",
    icon: UserCog,
    admin: true,
  },
  { to: "/pending", group: NAV_GROUPS[0], label: "Central de Pendências", icon: AlertTriangle },
  { to: "/simulacao", group: NAV_GROUPS[0], label: "Simulação", icon: Calculator },
  { to: "/banks", group: NAV_GROUPS[1], label: "Bancos Parceiros", icon: Building2, admin: true },
  { to: "/brokers", group: NAV_GROUPS[1], label: "Corretores", icon: UserCog, admin: true },
  { to: "/team", group: NAV_GROUPS[1], label: "Minha equipe", icon: Users2, brokerOnly: true },
  { to: "/commissions", group: NAV_GROUPS[1], label: "Comissões", icon: DollarSign },
  { to: "/support", group: NAV_GROUPS[3], label: "Materiais de Apoio", icon: BookOpen },
  { to: "/reports", group: NAV_GROUPS[2], label: "Relatórios", icon: BarChart3, admin: true },
  {
    to: "/users",
    group: NAV_GROUPS[2],
    label: "Usuários & Acessos",
    icon: ShieldCheck,
    adminOnly: true,
  },
  {
    to: "/settings/access-logs",
    group: NAV_GROUPS[2],
    label: "Auditoria & LGPD",
    icon: ShieldCheck,
    adminOnly: true,
  },
  { to: "/settings", group: NAV_GROUPS[2], label: "Configurações", icon: Settings, admin: true },
  { to: "/settings/account", group: NAV_GROUPS[3], label: "Minha conta", icon: UserCog },
  { to: "/settings/notifications", group: NAV_GROUPS[3], label: "Notificações", icon: Bell },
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

  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    function closeOnDesktop() {
      if (desktop.matches) setMenuOpen(false);
    }
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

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
  const items = NAV.filter((item) => {
    if (item.commercial) return isAdminOrManager && commercialAccess.data === true;
    if (item.adminOnly) return role === "admin";
    if (item.admin) return isAdminOrManager;
    if (item.brokerOnly) return role === "corretor";
    return true;
  });

  return (
    <TooltipProvider delayDuration={200}>
      <div className="flex min-h-dvh bg-background">
        <aside
          className={cn(
            "gradient-sidebar text-sidebar-foreground motion-reduce:transition-none sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-sidebar-border transition-[width] duration-300 ease-out lg:flex",
            collapsed ? "w-16" : "w-64",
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

          <AppNavigation items={items} collapsed={collapsed} leadDetail={leadDetail} />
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
                      aria-label="Sair"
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

        <main id="conteudo-principal" className="min-w-0 flex-1 flex flex-col">
          <header className="sticky top-0 z-30 flex min-h-12 items-center gap-1 border-b border-border bg-background/95 px-2 pt-[env(safe-area-inset-top)] backdrop-blur lg:justify-end lg:px-4">
            <div className="mr-auto flex min-w-0 items-center gap-2 lg:hidden">
              <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
                <SheetTrigger asChild>
                  <Button size="sm" variant="ghost" className="h-11 gap-1.5 px-2">
                    <Menu className="size-5" /> Menu
                  </Button>
                </SheetTrigger>
                <SheetContent
                  side="left"
                  aria-describedby={undefined}
                  className="flex h-dvh w-[min(21rem,calc(100vw-1rem))] flex-col gap-0 p-0 pl-[env(safe-area-inset-left)] pt-[env(safe-area-inset-top)]"
                >
                  <SheetTitle className="px-4 py-5 pr-16">Menu principal</SheetTitle>
                  <AppNavigation
                    items={items}
                    leadDetail={leadDetail}
                    mobile
                    onSelect={() => setMenuOpen(false)}
                  />
                  <div className="border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                    <p className="truncate text-sm font-medium">{user.email}</p>
                    <p className="text-xs capitalize text-muted-foreground">{role}</p>
                    <Button variant="ghost" onClick={signOut} className="mt-1 h-11 px-2">
                      <LogOut className="size-4" /> Sair
                    </Button>
                  </div>
                </SheetContent>
              </Sheet>
              <BrandLogo
                variant="auto"
                className="hidden h-6 max-w-[min(28vw,8rem)] object-contain min-[360px]:block"
              />
            </div>
            <Button
              ref={searchButton}
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Buscar"
              onClick={() => setSearchOpen(true)}
              className="size-11 text-muted-foreground lg:size-9"
            >
              <Search className="size-4" />
            </Button>
            <OnboardingTour />
            <ThemeToggle />
            <NotificationBell />
          </header>
          <div className="min-w-0 flex-1">
            <Outlet />
          </div>
        </main>
        {searchOpen && (
          <Suspense
            fallback={
              <p role="status" className="sr-only">
                Carregando busca…
              </p>
            }
          >
            <CommandPalette
              pages={items}
              onClose={() => {
                setSearchOpen(false);
                searchButton.current?.focus();
              }}
            />
          </Suspense>
        )}
        <AccessLogger />
      </div>
    </TooltipProvider>
  );
}

function AppNavigation({
  items,
  collapsed = false,
  leadDetail,
  mobile = false,
  onSelect,
}: {
  items: NavItem[];
  collapsed?: boolean;
  leadDetail: boolean;
  mobile?: boolean;
  onSelect?: () => void;
}) {
  return (
    <nav
      aria-label="Navegação principal"
      className={cn(
        "min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4 scrollbar-refined",
        collapsed ? "px-2" : "px-3",
      )}
    >
      {NAV_GROUPS.map((group) => {
        const destinations = items.filter((item) => item.group === group);
        if (!destinations.length) return null;
        return (
          <div key={group} className="mb-3 space-y-px">
            {!collapsed && (
              <p className="px-3 pb-1 text-[11px] font-semibold text-muted-foreground">{group}</p>
            )}
            {destinations.map(({ to, label, icon: Icon }) => {
              const link = (
                <Link
                  to={to}
                  aria-label={label}
                  aria-current={to === "/leads" && leadDetail ? "page" : undefined}
                  activeOptions={{ exact: true, includeSearch: false }}
                  onClick={(event) => {
                    if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey)
                      onSelect?.();
                  }}
                  className={cn(
                    "group relative flex items-center gap-3 rounded-md px-3 py-2 text-[13px] font-medium text-foreground/80 transition-colors hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:bg-gold/15 aria-[current=page]:font-semibold aria-[current=page]:text-foreground",
                    collapsed && "justify-center px-2 py-2.5",
                    mobile && "min-h-11 text-sm",
                  )}
                >
                  <span
                    className="absolute inset-y-2 left-0 hidden w-0.5 rounded-r-full bg-gold group-aria-[current=page]:block"
                    aria-hidden
                  />
                  <Icon className="size-4 shrink-0" strokeWidth={1.75} />
                  {!collapsed && <span>{label}</span>}
                </Link>
              );
              return collapsed ? (
                <Tooltip key={to}>
                  <TooltipTrigger asChild>{link}</TooltipTrigger>
                  <TooltipContent side="right">{label}</TooltipContent>
                </Tooltip>
              ) : (
                <div key={to}>{link}</div>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}
