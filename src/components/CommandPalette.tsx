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
import { User, UserCog, type LucideIcon } from "lucide-react";
import { assertQuery } from "@/lib/query-failure";

type Page = { to: string; label: string; icon: LucideIcon };

export function CommandPalette({ onClose, pages }: { onClose: () => void; pages: Page[] }) {
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const { role } = useAuth();
  const isAdminOrManager = role === "admin" || role === "gerente";

  const debounced = useDebounced(query, 200);

  const { data: leads = [] } = useQuery({
    queryKey: ["cmdk-leads", debounced],
    enabled: debounced.length >= 2 && query.trim() === debounced,
    queryFn: async ({ signal }) => {
      const escaped = debounced.replace(/[\\%_]/g, "\\$&").replace(/["\\]/g, "\\$&");
      const term = `"%${escaped}%"`;
      const data = assertQuery(
        await supabase
          .from("leads")
          .select("id, client_name, tax_id, phone, email, status")
          .or(
            `client_name.ilike.${term},tax_id.ilike.${term},phone.ilike.${term},email.ilike.${term}`,
          )
          .order("client_name")
          .order("id")
          .limit(8)
          .abortSignal(signal),
      );
      return data ?? [];
    },
  });

  const { data: brokers = [] } = useQuery({
    queryKey: ["cmdk-brokers", debounced],
    enabled: debounced.length >= 2 && query.trim() === debounced,
    queryFn: async ({ signal }) => {
      const escaped = debounced.replace(/[\\%_]/g, "\\$&").replace(/["\\]/g, "\\$&");
      const term = `"%${escaped}%"`;
      const data = assertQuery(
        await supabase
          .from("brokers")
          .select("id, full_name, email, city")
          .or(`full_name.ilike.${term},email.ilike.${term},city.ilike.${term}`)
          .order("full_name")
          .order("id")
          .limit(6)
          .abortSignal(signal),
      );
      return data ?? [];
    },
  });

  const go = (to: string) => {
    onClose();
    void navigate({ to });
  };

  return (
    <CommandDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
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
                <CommandItem
                  key={l.id}
                  value={`lead-${l.id}-${l.client_name}`}
                  onSelect={() => go(`/leads/${l.id}`)}
                >
                  <User className="h-4 w-4" />
                  <div className="flex flex-col min-w-0">
                    <span className="truncate">{l.client_name}</span>
                    <span className="text-[11px] text-muted-foreground truncate">
                      {[l.tax_id, l.phone, l.email].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                  <span className="ml-auto text-[10px] uppercase tracking-wider text-muted-foreground">
                    {l.status}
                  </span>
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
                <CommandItem
                  key={b.id}
                  value={`broker-${b.id}-${b.full_name}`}
                  onSelect={() => go(isAdminOrManager ? "/brokers" : "/team")}
                >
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
    const t = setTimeout(
      () => setV(typeof value === "string" ? (value.trim() as T) : value),
      delay,
    );
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}
