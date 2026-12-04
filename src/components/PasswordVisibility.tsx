import { Eye, EyeOff } from "lucide-react";

export function PasswordVisibility({ visible, onToggle, controls }: {
  visible: boolean;
  onToggle: () => void;
  controls: string;
}) {
  const Icon = visible ? EyeOff : Eye;
  return (
    <button
      type="button"
      aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
      aria-controls={controls}
      onClick={onToggle}
      className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}
