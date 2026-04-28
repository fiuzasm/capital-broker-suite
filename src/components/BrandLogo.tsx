import logoUrl from "@/assets/fc-logo.png";
import { cn } from "@/lib/utils";

/**
 * Logomarca oficial Ferreira Costa Capital.
 * O arquivo é preto sobre transparente — em fundos escuros usar variant="light" (inverte).
 */
export function BrandLogo({
  variant = "dark",
  className,
}: {
  variant?: "dark" | "light";
  className?: string;
}) {
  return (
    <img
      src={logoUrl}
      alt="Ferreira Costa Capital"
      draggable={false}
      className={cn(
        "h-8 w-auto select-none object-contain",
        variant === "light" && "invert brightness-0 [filter:brightness(0)_invert(1)]",
        className,
      )}
    />
  );
}
