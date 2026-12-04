import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QueryFeedback } from "@/components/QueryFeedback";
import { assertQuery } from "@/lib/query-failure";
import type { TablesInsert } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Bell } from "lucide-react";

type Prefs = {
  lead_stage_changed: boolean;
  document_reviewed: boolean;
  task_assigned: boolean;
  sla_breached: boolean;
};

const DEFAULTS: Prefs = {
  lead_stage_changed: true,
  document_reviewed: true,
  task_assigned: true,
  sla_breached: true,
};

const ITEMS: { key: keyof Prefs; title: string; desc: string; managerOnly?: boolean }[] = [
  {
    key: "lead_stage_changed",
    title: "Mudança de etapa do lead",
    desc: "Avisa quando um lead que você acompanha muda de etapa.",
  },
  {
    key: "document_reviewed",
    title: "Documento aprovado ou reprovado",
    desc: "Avisa quando um documento de um lead seu é avaliado.",
  },
  {
    key: "task_assigned",
    title: "Nova tarefa atribuída",
    desc: "Avisa quando alguém atribui uma tarefa para você.",
  },
  {
    key: "sla_breached",
    title: "SLA estourado",
    desc: "Aviso diário sobre leads parados além do prazo (gerentes/admins).",
    managerOnly: true,
  },
];

export const Route = createFileRoute("/_app/settings/notifications")({
  component: NotificationsPrefsPage,
});

function NotificationsPrefsPage() {
  const { user, role } = useAuth();
  const cache = useQueryClient();
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const key = ["notification-preferences", user?.id];
  const preferences = useQuery({
    queryKey: key,
    enabled: !!user,
    queryFn: async ({ signal }) => {
      const value = assertQuery(
        await supabase
          .from("notification_preferences")
          .select("lead_stage_changed,document_reviewed,task_assigned,sla_breached")
          .eq("user_id", user!.id)
          .abortSignal(signal)
          .maybeSingle(),
      );
      return value ?? DEFAULTS;
    },
  });

  const update = async (field: keyof Prefs, value: boolean) => {
    if (!user || saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const result = await supabase
        .from("notification_preferences")
        .upsert<TablesInsert<"notification_preferences">>(
          [{ user_id: user.id, [field]: value, updated_at: new Date().toISOString() }],
          { onConflict: "user_id", defaultToNull: false },
        )
        .select("lead_stage_changed,document_reviewed,task_assigned,sla_breached")
        .single();
      cache.setQueryData(key, assertQuery(result));
      toast.success("Preferência salva");
    } catch {
      toast.error("Erro ao salvar preferência");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const isManager = role === "admin" || role === "gerente";

  return (
    <div className="container mx-auto py-8 px-6 max-w-3xl">
      <div className="flex items-center gap-3 mb-6">
        <div className="h-10 w-10 rounded-lg bg-gold/15 flex items-center justify-center">
          <Bell className="h-5 w-5 text-foreground" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold">Notificações</h1>
          <p className="text-sm text-muted-foreground">
            Escolha quais avisos você quer receber no sistema.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Eventos</CardTitle>
          <CardDescription>As notificações aparecem no sino, no topo da tela.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-1">
          {!preferences.data || preferences.isError ? (
            <QueryFeedback error={preferences.error} onRetry={() => void preferences.refetch()} />
          ) : (
            ITEMS.filter((i) => !i.managerOnly || isManager).map((item) => (
              <div
                key={item.key}
                className="flex items-start justify-between gap-4 py-4 border-b last:border-b-0"
              >
                <div className="flex-1">
                  <Label htmlFor={item.key} className="text-sm font-medium cursor-pointer">
                    {item.title}
                  </Label>
                  <p className="text-xs text-muted-foreground mt-1">{item.desc}</p>
                </div>
                <Switch
                  id={item.key}
                  checked={preferences.data?.[item.key] ?? DEFAULTS[item.key]}
                  disabled={busy}
                  onCheckedChange={(v) => update(item.key, v)}
                />
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
