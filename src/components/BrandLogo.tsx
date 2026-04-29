import logoUrl from "@/assets/fc-logo.png";
import { cn } from "@/lib/utils";

/**
 * Logomarca oficial Ferreira Costa Capital.
 * O arquivo é preto sobre transparente — em fundos escuros usar variant="light" (inverte).
 */
export function BrandLogo({
  variant = "auto",
  className,
}: {
  /**
   * - "auto" (padrão): preta em tema claro, branca em tema escuro.
   * - "dark": sempre preta (para fundos claros).
   * - "light": sempre branca (para fundos escuros).
   */
  variant?: "dark" | "light" | "auto";
  className?: string;
}) {
  return (
    <img
      src={logoUrl}
      alt="Ferreira Costa Capital"
      draggable={false}
      className={cn(
        "h-8 w-auto select-none object-contain",
        variant === "light" && "[filter:brightness(0)_invert(1)]",
        variant === "auto" && "dark:[filter:brightness(0)_invert(1)]",
        className,
      )}
    />
  );
}
