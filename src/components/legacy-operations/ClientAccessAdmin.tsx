import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AdminStepUp } from "@/components/AdminStepUp";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

const database: SupabaseClient = supabase;

export function ClientAccessAdmin() {
  const { role, session, loading } = useAuth();
  const permission = useQuery({
    queryKey: ["legacy-client-administration", session?.user.id],
    enabled: role === "admin" && !!session,
    queryFn: async () => {
      const { data, error } = await database.rpc("legacy_contract_admin");
      if (error) throw error;
      return data === true;
    },
  });
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  async function manage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const action = form.get("action");
    if (action === "revoke" && !window.confirm("Revogar o acesso do cliente a esta operação?"))
      return;
    setBusy(true);
    setFeedback("");
    try {
      const { data, error } = await database.rpc("legacy_client_access_manage", {
        p_action: action,
        p_lead: form.get("lead"),
        p_email: form.get("email"),
        p_reason: form.get("reason"),
      });
      if (error) throw error;
      setFeedback(data ? "Alteração registrada." : "O acesso já está nesse estado.");
    } catch {
      setFeedback(
        "Não foi possível alterar o acesso. Confira se o e-mail confirmado pertence ao cliente da operação.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <PageContainer>
      <PageHeader
        title="Acessos ao Portal do Cliente"
        description="Vincule uma conta confirmada à operação correspondente."
      />
      {loading || (role === "admin" && permission.isPending) ? (
        <p role="status">Verificando acesso…</p>
      ) : role !== "admin" ? (
        <p>Acesso restrito à administração.</p>
      ) : permission.isError ? (
        <p role="alert">Não foi possível confirmar as permissões.</p>
      ) : !permission.data ? (
        <AdminStepUp onVerified={() => void permission.refetch()} />
      ) : (
        <form method="post" onSubmit={(event) => void manage(event)} className="max-w-lg space-y-4">
          <Label className="grid gap-2">
            Identificador da operação
            <Input name="lead" pattern="[0-9a-fA-F-]{36}" required />
          </Label>
          <Label className="grid gap-2">
            E-mail confirmado do cliente
            <Input name="email" type="email" maxLength={160} required />
          </Label>
          <Label className="grid gap-2">
            Justificativa
            <Input name="reason" minLength={8} maxLength={300} required />
          </Label>
          <Label className="grid gap-2">
            Ação
            <select name="action" className="h-10 rounded-md border bg-background px-2">
              <option value="grant">Autorizar</option>
              <option value="revoke">Revogar</option>
            </select>
          </Label>
          <Button disabled={busy}>Registrar</Button>
          {feedback && <p role="status">{feedback}</p>}
        </form>
      )}
    </PageContainer>
  );
}
