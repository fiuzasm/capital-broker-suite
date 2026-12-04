import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { PasswordVisibility } from "@/components/PasswordVisibility";
import { BrandLogo } from "@/components/BrandLogo";
import { CheckCircle2 } from "lucide-react";

export const Route = createFileRoute("/reset-password")({ component: ResetPasswordPage });

type RecoveryState = "checking" | "missing" | "invalid" | "unavailable" | "ready" | "done";

function ResetPasswordPage() {
  const [state, setState] = useState<RecoveryState>("checking");
  const [attempt, setAttempt] = useState(0);
  const recoveryToken = useRef<string | null>(null);
  const recoveryUser = useRef<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [show, setShow] = useState(false);
  const [pwd, setPwd] = useState("");
  const [pwd2, setPwd2] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const url = new URL(window.location.href);
    const fragment = new URLSearchParams(url.hash.slice(1));
    if (fragment.has("error") || fragment.has("error_code") || url.searchParams.has("error_code")) {
      setState("invalid");
      return;
    }
    if (fragment.get("type") === "recovery" && fragment.has("refresh_token")) {
      recoveryToken.current = fragment.get("access_token");
    }
    if (!recoveryToken.current) {
      setState("missing");
      return;
    }

    let current = true;
    setState("checking");
    const timeout = window.setTimeout(() => {
      current = false;
      setState("unavailable");
    }, 15000);

    // The SDK validates the implicit recovery callback before exposing its session.
    // An existing ordinary session cannot unlock this form.
    void supabase.auth
      .getSession()
      .then(async ({ data, error }) => {
        if (!current) return;
        if (error || data.session?.access_token !== recoveryToken.current) {
          setState(error?.name === "AuthRetryableFetchError" ? "unavailable" : "invalid");
          return;
        }
        const verified = await supabase.auth.getUser(data.session.access_token);
        if (!current) return;
        if (verified.error || !verified.data.user) {
          setState(verified.error?.name === "AuthRetryableFetchError" ? "unavailable" : "invalid");
          return;
        }
        recoveryUser.current = verified.data.user.id;
        setState("ready");
      })
      .catch(() => {
        if (current) setState("unavailable");
      })
      .finally(() => window.clearTimeout(timeout));

    return () => {
      current = false;
      window.clearTimeout(timeout);
    };
  }, [attempt]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (loading || state !== "ready") return;
    if (pwd.length < 8 || pwd !== pwd2) {
      setMessage("Use pelo menos 8 caracteres e confirme a mesma senha.");
      return;
    }
    setLoading(true);
    setMessage("");
    try {
      const { data } = await supabase.auth.getSession();
      if (
        data.session?.user.id !== recoveryUser.current ||
        data.session?.access_token !== recoveryToken.current
      ) {
        setState("invalid");
        return;
      }
      const { error } = await supabase.auth.updateUser({ password: pwd });
      if (error) {
        if (error.status === 401 || error.status === 403) setState("invalid");
        else
          setMessage("Não foi possível redefinir a senha. Escolha outra senha ou tente novamente.");
        return;
      }
      setPwd("");
      setPwd2("");
      setState("done");
      await supabase.auth.signOut();
    } catch {
      setMessage("Sem confirmação da redefinição. Confira sua conexão e tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-mesh-soft p-4 sm:p-6">
      <div className="w-full max-w-[420px]">
        <div className="mb-6 flex justify-center">
          <BrandLogo variant="auto" className="h-6" />
        </div>
        <Card className="space-y-5 border-border/60 bg-card/95 p-5 shadow-lift sm:p-8">
          <h1 className="text-2xl font-bold text-primary">Definir nova senha</h1>
          {state === "checking" && (
            <p role="status" className="text-sm text-muted-foreground">
              Validando link de recuperação…
            </p>
          )}
          {(state === "missing" || state === "invalid" || state === "unavailable") && (
            <div className="space-y-4">
              <p role="status" className="text-sm text-muted-foreground">
                {state === "missing" &&
                  "Abra o link enviado ao seu e-mail para redefinir sua senha."}
                {state === "invalid" &&
                  "Este link expirou, já foi usado ou é inválido. Solicite um novo link para continuar."}
                {state === "unavailable" &&
                  "A validação está temporariamente indisponível. Confira sua conexão e tente novamente."}
              </p>
              {state === "unavailable" && (
                <Button variant="outline" onClick={() => setAttempt((value) => value + 1)}>
                  Tentar validar novamente
                </Button>
              )}
              <Button asChild className="w-full">
                <Link to="/forgot-password">Solicitar novo link</Link>
              </Button>
              <Link to="/login" className="block py-2 text-center text-sm underline">
                Voltar ao login
              </Link>
            </div>
          )}
          {state === "done" && (
            <>
              <p role="status" className="flex items-center gap-2 font-medium text-success-text">
                <CheckCircle2 className="size-5" /> Senha redefinida
              </p>
              <Button asChild className="w-full">
                <Link to="/login">Entrar com a nova senha</Link>
              </Button>
            </>
          )}
          {state === "ready" && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <p role="status" className="text-sm font-medium text-success-text">
                Link verificado
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="new-password">Nova senha</Label>
                <div className="relative">
                  <Input
                    id="new-password"
                    type={show ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={pwd}
                    onChange={(event) => setPwd(event.target.value)}
                    placeholder="Mínimo 8 caracteres"
                    className="h-11 pr-12"
                  />
                  <PasswordVisibility
                    controls="new-password"
                    visible={show}
                    onToggle={() => setShow(!show)}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirm-password">Confirmar nova senha</Label>
                <Input
                  id="confirm-password"
                  type={show ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={pwd2}
                  onChange={(event) => setPwd2(event.target.value)}
                  className="h-11"
                />
              </div>
              {message && (
                <p role="alert" className="text-sm text-destructive">
                  {message}
                </p>
              )}
              <Button type="submit" disabled={loading} className="h-11 w-full">
                {loading ? "Salvando…" : "Salvar nova senha"}
              </Button>
            </form>
          )}
        </Card>
      </div>
    </main>
  );
}
