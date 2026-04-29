import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import {
  LayoutDashboard, Users, KanbanSquare, AlertTriangle, Calculator, Building2,
  UserCog, Users2, DollarSign, BookOpen, BarChart3, ShieldCheck, Settings,
  User, Bell,
} from "lucide-react";

type NavItem = { to: string; label: string; icon: any; admin?: boolean; adminOnly?: boolean; brokerOnly?: boolean };

const NAV_PAGES: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/leads", label: "Leads", icon: Users },
  { to: "/funnel", label: "Funil Kanban", icon: KanbanSquare },
  { to: "/pending", label: "Central de Pendências", icon: AlertTriangle },
  { to: "/simulacao", label: "Simulação", icon: Calculator },
  { to: "/banks", label: "Bancos Parceiros", icon: Building2, admin: true },
  { to: "/brokers", label: "Corretores", icon: UserCog, admin: true },
  { to: "/team", label: "Minha equipe", icon: Users2, brokerOnly: true },
  { to: "/commissions", label: "Comissões", icon: DollarSign },
  { to: "/support", label: "Materiais de Apoio", icon: BookOpen },
  { to: "/reports", label: "Relatórios", icon: BarChart3, admin: true },
  { to: "/users", label: "Usuários & Acessos", icon: ShieldCheck, adminOnly: true },
  { to: "/settings", label: "Configurações", icon: Settings, admin: true },
  { to: "/settings/notifications", label: "Preferências de notificação", icon: Bell },
];

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const { role } = useAuth();
  const isAdminOrManager = role === "admin" || role === "gerente";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const debounced = useDebounced(query, 200);

  const { data: leads = [] } = useQuery({
    queryKey: ["cmdk-leads", debounced],
    enabled: open && debounced.length >= 2,
    queryFn: async () => {
      const term = `%${debounced}%`;
      const { data } = await supabase
        .from("leads")
        .select("id, client_name, tax_id, phone, email, status")
        .or(`client_name.ilike.${term},tax_id.ilike.${term},phone.ilike.${term},email.ilike.${term}`)
        .limit(8);
      return data ?? [];
    },
  });

  const { data: brokers = [] } = useQuery({
    queryKey: ["cmdk-brokers", debounced],
    enabled: open && debounced.length >= 2,
    queryFn: async () => {
      const term = `%${debounced}%`;
      const { data } = await supabase
        .from("brokers")
        .select("id, full_name, email, city")
        .or(`full_name.ilike.${term},email.ilike.${term},city.ilike.${term}`)
        .limit(6);
      return data ?? [];
    },
  });

  const pages = NAV_PAGES.filter((p) => {
    if (p.adminOnly) return role === "admin";
    if (p.admin) return isAdminOrManager;
    if (p.brokerOnly) return role === "corretor";
    return true;
  });

  const go = (to: string) => {
    setOpen(false);
    setQuery("");
    navigate({ to });
  };

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput
        placeholder="Buscar lead, corretor, página... (CPF, telefone, e-mail)"
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        <CommandEmpty>
          {debounced.length < 2 ? "Digite ao menos 2 caracteres..." : "Nada encontrado."}
        </CommandEmpty>

        {leads.length > 0 && (
          <>
            <CommandGroup heading="Leads">
              {leads.map((l) => (
                <CommandItem key={l.id} value={`lead-${l.id}-${l.client_name}`} onSelect={() => go(`/leads/${l.id}`)}>
                  <User className="h-4 w-4" />
                  <div className="flex flex-col min-w-0">
                    <span className="truncate">{l.client_name}</span>
                    <span className="text-[11px] text-muted-foreground truncate">
                      {[l.tax_id, l.phone, l.email].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                  <span className="ml-auto text-[10px] uppercase tracking-wider text-muted-foreground">{l.status}</span>
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandSeparator />
          </>
        )}

        {brokers.length > 0 && (
          <>
            <CommandGroup heading="Corretores">
              {brokers.map((b) => (
                <CommandItem key={b.id} value={`broker-${b.id}-${b.full_name}`} onSelect={() => go(isAdminOrManager ? "/brokers" : "/team")}>
                  <UserCog className="h-4 w-4" />
                  <div className="flex flex-col min-w-0">
                    <span className="truncate">{b.full_name}</span>
                    <span className="text-[11px] text-muted-foreground truncate">
                      {[b.email, b.city].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandSeparator />
          </>
        )}

        <CommandGroup heading="Páginas">
          {pages.map((p) => {
            const Icon = p.icon;
            return (
              <CommandItem key={p.to} value={`page-${p.to}-${p.label}`} onSelect={() => go(p.to)}>
                <Icon className="h-4 w-4" />
                <span>{p.label}</span>
                <span className="ml-auto text-[10px] text-muted-foreground">{p.to}</span>
              </CommandItem>
            );
          })}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}

function useDebounced<T>(value: T, delay = 200) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}
