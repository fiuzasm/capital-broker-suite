import { useCallback, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  focusTitle = false,
  className,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  eyebrow?: string;
  focusTitle?: boolean;
  className?: string;
}) {
  const heading = useCallback(
    (element: HTMLHeadingElement | null) => {
      if (focusTitle) element?.focus({ preventScroll: true });
    },
    [focusTitle],
  );
  return (
    <div
      className={cn(
        "mb-5 flex min-w-0 flex-col gap-3 md:mb-8 xl:flex-row xl:items-end xl:justify-between xl:gap-6",
        className,
      )}
    >
      <div className="animate-float-up min-w-0">
        {eyebrow && (
          <div className="text-[10.5px] uppercase tracking-[0.22em] text-gold-text font-semibold mb-2">
            {eyebrow}
          </div>
        )}
        <h1
          ref={heading}
          tabIndex={focusTitle ? -1 : undefined}
          className="text-[28px] md:text-[34px] leading-[1.1] font-semibold wrap-anywhere text-foreground tracking-[-0.025em]"
        >
          {title}
        </h1>
        {description && (
          <p className="text-muted-foreground mt-2 text-[14px] md:text-[15px] max-w-2xl leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex min-w-0 flex-wrap items-center gap-2 [&_button]:max-w-full [&_button]:whitespace-normal">
          {actions}
        </div>
      )}
    </div>
  );
}

export function PageContainer({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mx-auto min-h-full w-full min-w-0 max-w-[1600px] px-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] py-4 sm:px-6 sm:py-6 lg:px-8 xl:p-10",
        className,
      )}
    >
      {children}
    </div>
  );
}
