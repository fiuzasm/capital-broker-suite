import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

export function StatCard({
  label, value, icon: Icon, hint, accent = "primary", trend, highlight,
}: {
  label: string;
  value: string | number;
  icon: LucideIcon;
  hint?: string;
  accent?: "primary" | "gold" | "success" | "destructive" | "warning";
  trend?: { value: string; positive?: boolean };
  highlight?: boolean;
}) {
  const accentMap = {
    primary: "bg-primary/10 text-primary ring-1 ring-primary/15",
    gold: "bg-gold/15 text-gold ring-1 ring-gold/30",
    success: "bg-success/10 text-success ring-1 ring-success/20",
    destructive: "bg-destructive/10 text-destructive ring-1 ring-destructive/20",
    warning: "bg-warning/15 text-warning ring-1 ring-warning/25",
  };
  const valueAccent = accent === "gold" ? "text-primary" : "text-primary";
  return (
    <Card
      className={cn(
        "relative p-5 border-border/60 card-premium overflow-hidden bg-gradient-to-br from-card to-secondary/30",
        highlight && "ribbon-gold border-gold/40",
      )}
    >
      <div className="absolute -right-6 -bottom-6 h-24 w-24 rounded-full opacity-[0.04] bg-primary blur-2xl" aria-hidden />
      <div className="relative flex items-start justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <div className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground font-semibold">{label}</div>
          <div className={cn("text-3xl font-bold tracking-tight", valueAccent)}>{value}</div>
          {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
          {trend && (
            <div className={cn("text-xs font-semibold inline-flex items-center gap-1", trend.positive ? "text-success" : "text-destructive")}>
              <span>{trend.positive ? "▲" : "▼"}</span> {trend.value}
            </div>
          )}
        </div>
        <div className={cn("h-11 w-11 rounded-xl flex items-center justify-center flex-shrink-0", accentMap[accent])}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </Card>
  );
}
