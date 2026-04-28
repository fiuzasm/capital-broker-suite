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
    primary: "bg-primary/8 text-primary",
    gold: "bg-gold/12 text-gold",
    success: "bg-success/10 text-success",
    destructive: "bg-destructive/10 text-destructive",
    warning: "bg-warning/12 text-warning",
  };
  return (
    <Card
      className={cn(
        "relative p-6 border-border/70 card-premium overflow-hidden bg-card",
        highlight && "ring-1 ring-gold/40 border-gold/30",
      )}
    >
      <div className="relative flex items-start justify-between gap-4">
        <div className="space-y-2 min-w-0">
          <div className="text-[10.5px] uppercase tracking-[0.18em] text-muted-foreground font-semibold">{label}</div>
          <div className="text-[28px] leading-none font-semibold tracking-[-0.025em] text-foreground tabular-nums">{value}</div>
          {hint && <div className="text-[12.5px] text-muted-foreground">{hint}</div>}
          {trend && (
            <div className={cn("text-[12px] font-semibold inline-flex items-center gap-1 mt-1", trend.positive ? "text-success" : "text-destructive")}>
              <span className="text-[9px]">{trend.positive ? "▲" : "▼"}</span> {trend.value}
            </div>
          )}
        </div>
        <div className={cn("h-9 w-9 rounded-lg flex items-center justify-center flex-shrink-0", accentMap[accent])}>
          <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </div>
      </div>
    </Card>
  );
}
