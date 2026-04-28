import { cn } from "@/lib/utils";
import { STATUS_COLORS, STATUS_LABELS } from "@/lib/format";

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <span className={cn(
      "inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border",
      STATUS_COLORS[status] ?? "bg-muted text-muted-foreground border-border",
      className,
    )}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}
