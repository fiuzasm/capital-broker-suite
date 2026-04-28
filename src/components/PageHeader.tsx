import { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHeader({
  title, description, actions, className,
}: { title: string; description?: string; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn("relative flex items-start justify-between gap-4 mb-8 pb-5 border-b border-border/50", className)}>
      <div className="absolute left-0 -bottom-px h-[2px] w-20 gradient-gold rounded-full" aria-hidden />
      <div className="animate-float-up">
        <h1 className="text-3xl md:text-4xl font-bold text-primary tracking-tight">{title}</h1>
        {description && <p className="text-muted-foreground mt-1.5 text-sm md:text-base">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 flex-shrink-0">{actions}</div>}
    </div>
  );
}

export function PageContainer({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("p-6 md:p-8 max-w-[1600px] mx-auto bg-mesh-soft min-h-full", className)}>{children}</div>;
}
