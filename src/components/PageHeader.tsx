import { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  className,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  eyebrow?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex items-end justify-between gap-6 mb-10", className)}>
      <div className="animate-float-up min-w-0">
        {eyebrow && (
          <div className="text-[10.5px] uppercase tracking-[0.22em] text-gold font-semibold mb-2">
            {eyebrow}
          </div>
        )}
        <h1 className="text-[28px] md:text-[34px] leading-[1.1] font-semibold text-foreground tracking-[-0.025em]">
          {title}
        </h1>
        {description && (
          <p className="text-muted-foreground mt-2 text-[14px] md:text-[15px] max-w-2xl leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 flex-shrink-0">{actions}</div>}
    </div>
  );
}

export function PageContainer({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("p-8 md:p-10 lg:p-12 max-w-[1600px] mx-auto min-h-full", className)}>
      {children}
    </div>
  );
}
