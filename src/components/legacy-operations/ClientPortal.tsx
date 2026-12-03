import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BrandLogo } from "@/components/BrandLogo";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { fmtBRLFull, fmtDate, STATUS_LABELS } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const database: SupabaseClient = supabase;
type Operation = {
  id: string;
  number: string | null;
  operation_type: string;
  status: string;
  requested: number | null;
  created_at: string;
  updated_at: string;
};
type Notification = { id: string; status: string; read_at: string | null; created_at: string };
type Summary = { email: string; operations: Operation[]; notifications: Notification[] };
const productNames: Record<string, string> = {
  cgi: "Home Equity",
  financiamento: "Financiamento imobiliário",
  auto_equity: "Auto Equity",
  financiamento_auto: "Financiamento de automóveis",
  capital_giro: "Crédito empresarial",
};

function useClientPortal() {
  const { loading, user } = useAuth();
  const query = useQuery({
    queryKey: ["legacy-client-portal", user?.id],
    enabled: !!user && !loading,
    refetchInterval: 30_000,
    queryFn: async (): Promise<Summary | null> => {
      const { data, error } = await database.rpc("legacy_client_summary");
      if (error) throw error;
      return data;
    },
  });
  return { loading: loading || (!!user && query.isPending), query };
}
function PortalShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8">
        <BrandLogo />
        {children}
      </div>
    </main>
  );
}

export function ClientPortalLayout() {
  return (
    <PortalShell>
      <Outlet />
    </PortalShell>
  );
}

export function ClientLogin() {
  const navigate = useNavigate();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage("");
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: String(form.get("email")).trim(),
        password: String(form.get("password")),
      });
      if (error) throw error;
      const summary = await database.rpc("legacy_client_summary");
      if (summary.error || !summary.data) {
        await supabase.auth.signOut();
        setMessage("O acesso ainda não está disponível. Fale com seu consultor.");
        return;
      }
      await navigate({ to: "/cliente" });
    } catch {
      setMessage("Não foi possível entrar. Confira seus dados e tente novamente.");
    } finally {
      setPending(false);
    }
  }
  return (
    <Card className="mx-auto max-w-md space-y-4 p-6">
      <h1 className="text-2xl font-semibold">Portal do Cliente</h1>
      <form method="post" onSubmit={(event) => void signIn(event)} className="space-y-4">
        <Label className="grid gap-2">
          E-mail
          <Input type="email" name="email" autoComplete="email" required />
        </Label>
        <Label className="grid gap-2">
          Senha
          <Input type="password" name="password" autoComplete="current-password" required />
        </Label>
        {message && <p role="alert">{message}</p>}
        <Button disabled={pending}>Entrar</Button>
      </form>
      <Link className="underline" to="/forgot-password">
        Recuperar senha
      </Link>
    </Card>
  );
}

export function ClientPortal({ page }: { page: "operations" | "account" | "notifications" }) {
  const { loading, query } = useClientPortal();
  const navigate = useNavigate();
  const [updateError, setUpdateError] = useState("");
  if (loading) return <p role="status">Carregando o portal…</p>;
  if (query.error) return <p role="alert">O portal está indisponível. Tente novamente.</p>;
  const summary = query.data;
  if (!summary)
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Portal do Cliente</h1>
        <p>Entre com um acesso autorizado pela sua equipe de atendimento.</p>
        <Button asChild>
          <Link to="/cliente/login">Entrar no portal</Link>
        </Button>
      </div>
    );
  async function markRead(id: string) {
    setUpdateError("");
    const { error } = await database.rpc("legacy_client_read_update", { p_update: id });
    if (error) setUpdateError("Não foi possível atualizar a notificação.");
    await query.refetch();
  }
  return (
    <>
      <nav aria-label="Portal do Cliente" className="flex flex-wrap gap-4 border-b pb-4">
        <Link to="/cliente" activeOptions={{ exact: true }}>
          Operações
        </Link>
        <Link to="/cliente/notificacoes">Notificações</Link>
        <Link to="/cliente/conta">Minha conta</Link>
        <button
          className="ml-auto underline"
          onClick={async () => {
            await supabase.auth.signOut();
            await navigate({ to: "/cliente/login" });
          }}
        >
          Sair
        </button>
      </nav>
      {page === "operations" && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-semibold">Suas operações</h1>
            <Button variant="outline" onClick={() => void query.refetch()}>
              Atualizar
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {summary.operations.map((op) => (
              <Card className="space-y-2 p-5" key={op.id}>
                <h2 className="font-semibold">
                  {productNames[op.operation_type] ?? "Operação de crédito"}
                </h2>
                {op.number && <p>Protocolo {op.number}</p>}
                <p>{STATUS_LABELS[op.status] ?? "Em acompanhamento"}</p>
                <p>
                  Crédito solicitado {op.requested == null ? "a definir" : fmtBRLFull(op.requested)}
                </p>
                <p>Atualização em {fmtDate(op.updated_at)}</p>
              </Card>
            ))}
          </div>
          {summary.operations.length === 0 && <p>Nenhuma operação disponível.</p>}
        </>
      )}
      {page === "notifications" && (
        <section className="space-y-3">
          <h1 className="text-2xl font-semibold">Notificações</h1>
          {updateError && <p role="alert">{updateError}</p>}
          {summary.notifications.length === 0 && <p>Nenhuma notificação disponível.</p>}
          <ul className="space-y-3">
            {summary.notifications.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
              >
                <span>
                  {item.status === "access_granted"
                    ? "Acesso à operação autorizado"
                    : (STATUS_LABELS[item.status] ?? "Operação atualizada")}{" "}
                  · {fmtDate(item.created_at)}
                </span>
                {item.read_at === null ? (
                  <Button variant="outline" onClick={() => void markRead(item.id)}>
                    Marcar como lida
                  </Button>
                ) : (
                  <span className="text-muted-foreground">Lida</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {page === "account" && (
        <section className="space-y-4">
          <h1 className="text-2xl font-semibold">Minha conta</h1>
          <p>E-mail de acesso {summary.email}</p>
          <Link to="/forgot-password" className="underline">
            Alterar senha
          </Link>
        </section>
      )}
    </>
  );
}
