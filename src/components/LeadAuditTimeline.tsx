import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { History, Activity, FileText, ArrowRight, User, Clock, CheckCircle2, XCircle, Edit3 } from "lucide-react";
import { STATUS_LABELS } from "@/lib/format";

type HistoryRow = {
  id: string;
  user_id: string | null;
  action: string;
  details: any;
  created_at: string;
  profiles?: { full_name: string | null } | null;
};

const ACTION_META: Record<string, { label: string; icon: any; color: string }> = {
  status_changed: { label: "Mudança de etapa", icon: ArrowRight, color: "text-blue-600 bg-blue-500/10 border-blue-500/20" },
  document_uploaded: { label: "Documento enviado", icon: FileText, color: "text-emerald-600 bg-emerald-500/10 border-emerald-500/20" },
  document_approved: { label: "Documento aprovado", icon: CheckCircle2, color: "text-success bg-success/10 border-success/20" },
  document_rejected: { label: "Documento reprovado", icon: XCircle, color: "text-destructive bg-destructive/10 border-destructive/20" },
  lead_updated: { label: "Lead atualizado", icon: Edit3, color: "text-primary bg-primary/10 border-primary/20" },
  lead_created: { label: "Lead criado", icon: User, color: "text-gold bg-gold/10 border-gold/20" },
};

function metaFor(action: string) {
  return ACTION_META[action] ?? { label: action, icon: Activity, color: "text-muted-foreground bg-muted border-border" };
}

function formatDetails(action: string, details: any): string | null {
  if (!details) return null;
  try {
    if (action === "status_changed" && details.from && details.to) {
      const from = STATUS_LABELS[details.from] ?? details.from;
      const to = STATUS_LABELS[details.to] ?? details.to;
      return `${from} → ${to}`;
    }
    if (typeof details === "string") return details;
    if (details.doc_name) return details.doc_name;
    if (details.message) return details.message;
    const keys = Object.keys(details);
    if (keys.length === 0) return null;
    return keys.map((k) => `${k}: ${JSON.stringify(details[k])}`).join(" · ");
  } catch {
    return null;
  }
}

function fmtRelative(d: string) {
  const date = new Date(d);
  const diff = (Date.now() - date.getTime()) / 1000;
  if (diff < 60) return "agora";
  if (diff < 3600) return `há ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `há ${Math.floor(diff / 3600)} h`;
  if (diff < 86400 * 7) return `há ${Math.floor(diff / 86400)} d`;
  return date.toLocaleDateString("pt-BR");
}

export function LeadAuditTimeline({ leadId }: { leadId: string }) {
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["lead-history", leadId],
    queryFn: async (): Promise<HistoryRow[]> => {
      const { data: history } = await supabase
        .from("proposal_history")
        .select("*")
        .eq("lead_id", leadId)
        .order("created_at", { ascending: false });
      const list = (history ?? []) as HistoryRow[];
      const userIds = Array.from(new Set(list.map((r) => r.user_id).filter(Boolean))) as string[];
      if (userIds.length === 0) return list;
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", userIds);
      const map = new Map((profs ?? []).map((p) => [p.id, p]));
      return list.map((r) => ({
        ...r,
        profiles: r.user_id ? { full_name: map.get(r.user_id)?.full_name ?? null } : null,
      }));
    },
  });

  return (
    <Card className="p-6 border-border/60 shadow-card">
      <div className="flex items-center gap-2 mb-5">
        <History className="h-4 w-4 text-primary" />
        <h3 className="font-semibold">Histórico do lead</h3>
        <span className="text-[11px] text-muted-foreground ml-auto">{rows.length} eventos</span>
      </div>

      {isLoading ? (
        <div className="text-sm text-muted-foreground py-6 text-center">Carregando...</div>
      ) : rows.length === 0 ? (
        <div className="text-sm text-muted-foreground py-8 text-center">
          Nenhum evento registrado ainda.
          <div className="text-[12px] text-muted-foreground/70 mt-1">
            Mudanças de status, uploads e atualizações aparecerão aqui.
          </div>
        </div>
      ) : (
        <ol className="relative border-l border-border ml-3 space-y-5">
          {rows.map((r) => {
            const meta = metaFor(r.action);
            const Icon = meta.icon;
            const detail = formatDetails(r.action, r.details);
            return (
              <li key={r.id} className="ml-6 relative">
                <span className={`absolute -left-[34px] top-0 h-7 w-7 rounded-full border flex items-center justify-center ${meta.color}`}>
                  <Icon className="h-3.5 w-3.5" strokeWidth={2} />
                </span>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-medium text-foreground">{meta.label}</div>
                    {detail && (
                      <div className="text-[12.5px] text-muted-foreground mt-0.5 break-words">{detail}</div>
                    )}
                    <div className="flex items-center gap-2 mt-1.5 text-[11px] text-muted-foreground">
                      <User className="h-3 w-3" />
                      <span>{r.profiles?.full_name ?? "Sistema"}</span>
                      <span className="text-muted-foreground/40">·</span>
                      <Clock className="h-3 w-3" />
                      <span title={new Date(r.created_at).toLocaleString("pt-BR")}>{fmtRelative(r.created_at)}</span>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}
