import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { queryFailureMessage } from "@/lib/query-failure";

export function QueryFeedback({ error, onRetry }: { error?: unknown; onRetry: () => void }) {
  if (!error)
    return (
      <p className="py-8 text-center text-muted-foreground" role="status">
        Carregando dados…
      </p>
    );
  return (
    <div className="space-y-3 py-8 text-center" role="alert">
      <p>{queryFailureMessage(error)}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="outline" onClick={onRetry}>
          Tentar novamente
        </Button>
        {queryFailureMessage(error).startsWith("Sua sessão expirou") && (
          <Button asChild>
            <Link to="/login">Entrar novamente</Link>
          </Button>
        )}
      </div>
    </div>
  );
}
