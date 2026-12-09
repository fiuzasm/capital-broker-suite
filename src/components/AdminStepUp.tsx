import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function useAdminAuthorization() {
  const { role, session } = useAuth();
  return useQuery({
    queryKey: ["admin-authorization", session?.user.id],
    enabled: role === "admin" && !!session,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_can_manage_users");
      if (error) throw error;
      return data === true;
    },
  });
}

export function AdminStepUp({ onVerified }: { onVerified: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) throw error;
      const factor = data.totp.find((entry) => entry.status === "verified");
      if (!factor) {
        setMessage("Cadastre um autenticador em Minha conta para continuar.");
        return;
      }
      const { error: verificationError } = await supabase.auth.mfa.challengeAndVerify({
        factorId: factor.id,
        code,
      });
      if (verificationError) throw verificationError;
      setCode("");
      onVerified();
    } catch {
      setMessage(
        "Não foi possível verificar o código. Confira seu autenticador e tente novamente.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={verify} className="max-w-md space-y-3 rounded-lg border p-4">
      <label htmlFor="admin-totp">Código do autenticador</label>
      <Input
        id="admin-totp"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        pattern="[0-9]{6}"
        value={code}
        onChange={(event) => setCode(event.target.value)}
        required
      />
      <Button disabled={busy}>Verificar</Button>
      <Link to="/settings/account" className="ml-4 underline">
        Minha conta
      </Link>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
