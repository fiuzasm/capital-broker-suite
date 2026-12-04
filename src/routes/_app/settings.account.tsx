import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { PageHeader } from "@/components/PageHeader";
import { toast } from "sonner";
import { ShieldCheck, Smartphone, Trash2, AlertTriangle, KeyRound, Check } from "lucide-react";

export const Route = createFileRoute("/_app/settings/account")({ component: AccountSettings });

type Factor = { id: string; status: string; friendly_name?: string; factor_type: string };

function AccountSettings() {
  const { user } = useAuth();
  const [factors, setFactors] = useState<Factor[]>([]);
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);

  // Exclusão
  const [delOpen, setDelOpen] = useState(false);
  const [delReason, setDelReason] = useState("");
  const [delConfirm, setDelConfirm] = useState("");
  const [pendingRequest, setPendingRequest] = useState<{
    id: string;
    status: string;
    requested_at: string;
  } | null>(null);

  async function loadFactors() {
    const { data } = await supabase.auth.mfa.listFactors();
    const all = [...(data?.totp ?? [])] as Factor[];
    setFactors(all);
  }

  async function loadDeletion() {
    if (!user) return;
    const { data } = await supabase
      .from("data_deletion_requests")
      .select("id,status,requested_at")
      .eq("user_id", user.id)
      .eq("status", "pending")
      .maybeSingle();
    setPendingRequest(data ?? null);
  }

  useEffect(() => {
    loadFactors();
    loadDeletion();
  }, [user?.id]);

  async function startEnroll() {
    setBusy(true);
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "Authenticator",
    });
    setBusy(false);
    if (error) {
      toast.error("Falha ao iniciar 2FA", { description: error.message });
      return;
    }
    setQr(data?.totp?.qr_code ?? null);
    setSecret(data?.totp?.secret ?? null);
    setFactorId(data?.id ?? null);
    setEnrollOpen(true);
  }

  async function verifyEnroll() {
    if (!factorId || !otp) return;
    setBusy(true);
    const challenge = await supabase.auth.mfa.challenge({ factorId });
    if (challenge.error || !challenge.data) {
      setBusy(false);
      toast.error("Erro no desafio", { description: challenge.error?.message });
      return;
    }
    const { error } = await supabase.auth.mfa.verify({
      factorId,
      challengeId: challenge.data.id,
      code: otp,
    });
    setBusy(false);
    if (error) {
      toast.error("Código inválido", { description: error.message });
      return;
    }
    toast.success("2FA ativado!");
    setEnrollOpen(false);
    setOtp("");
    setQr(null);
    setSecret(null);
    setFactorId(null);
    loadFactors();
  }

  async function unenroll(id: string) {
    if (!confirm("Remover este fator de autenticação?")) return;
    const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
    if (error) return toast.error("Falha ao remover", { description: error.message });
    toast.success("Fator removido");
    loadFactors();
  }

  async function submitDeletion() {
    if (delConfirm !== "EXCLUIR") {
      toast.error("Digite EXCLUIR para confirmar.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc("request_account_deletion", {
      _reason: delReason || undefined,
    });
    setBusy(false);
    if (error) {
      toast.error("Não foi possível solicitar", { description: error.message });
      return;
    }
    toast.success("Solicitação enviada. Um administrador irá revisar.");
    setDelOpen(false);
    setDelReason("");
    setDelConfirm("");
    loadDeletion();
  }

  const verifiedTotp = factors.filter((f) => f.factor_type === "totp" && f.status === "verified");

  return (
    <div className="container max-w-3xl mx-auto p-6 space-y-6">
      <PageHeader
        title="Minha conta"
        description="Segurança da conta, autenticação em duas etapas e dados pessoais (LGPD)."
      />

      {/* 2FA */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" /> Autenticação em duas etapas
          </CardTitle>
          <CardDescription>
            Adicione uma camada extra de segurança usando um aplicativo autenticador (Google
            Authenticator, 1Password, Authy).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {verifiedTotp.length === 0 ? (
            <Alert>
              <Smartphone className="h-4 w-4" />
              <AlertTitle>Nenhum fator ativo</AlertTitle>
              <AlertDescription>
                Recomendamos ativar o 2FA, principalmente se você é admin ou gerente.
              </AlertDescription>
            </Alert>
          ) : (
            <div className="space-y-2">
              {verifiedTotp.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between rounded-md border border-border p-3"
                >
                  <div className="flex items-center gap-3">
                    <Check className="h-4 w-4 text-success-text" />
                    <div>
                      <div className="text-sm font-medium">
                        {f.friendly_name ?? "Authenticator"}
                      </div>
                      <div className="text-xs text-muted-foreground">Ativo · TOTP</div>
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => unenroll(f.id)}>
                    Remover
                  </Button>
                </div>
              ))}
            </div>
          )}
          <Button
            onClick={startEnroll}
            disabled={busy}
            className="gradient-primary text-primary-foreground"
          >
            <KeyRound className="h-4 w-4 mr-2" />{" "}
            {verifiedTotp.length === 0 ? "Ativar 2FA" : "Adicionar outro app"}
          </Button>
        </CardContent>
      </Card>

      {/* LGPD */}
      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive-text">
            <Trash2 className="h-5 w-5" /> Excluir meus dados
          </CardTitle>
          <CardDescription>
            De acordo com a LGPD, você pode solicitar a exclusão dos seus dados pessoais. A
            solicitação passa por aprovação de um administrador.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {pendingRequest ? (
            <Alert>
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Solicitação pendente</AlertTitle>
              <AlertDescription>
                Enviada em {new Date(pendingRequest.requested_at).toLocaleString("pt-BR")}.
                Aguardando análise do administrador.
              </AlertDescription>
            </Alert>
          ) : (
            <Button
              variant="destructive"
              className="bg-destructive-action text-white hover:bg-destructive-action/90"
              onClick={() => setDelOpen(true)}
            >
              <Trash2 className="h-4 w-4 mr-2" /> Solicitar exclusão
            </Button>
          )}
          <p className="text-xs text-muted-foreground mt-3">
            Após aprovação, seus dados pessoais serão anonimizados. Registros operacionais (leads,
            comissões) são preservados conforme obrigações legais. Veja a{" "}
            <a href="/privacidade" className="underline">
              Política de Privacidade
            </a>
            .
          </p>
        </CardContent>
      </Card>

      {/* Enroll dialog */}
      <Dialog open={enrollOpen} onOpenChange={setEnrollOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Configurar 2FA</DialogTitle>
            <DialogDescription>
              Escaneie o QR Code com seu app autenticador e digite o código gerado.
            </DialogDescription>
          </DialogHeader>
          {qr && (
            <div className="flex flex-col items-center gap-3">
              <img
                src={qr}
                alt="QR Code 2FA"
                className="h-44 w-44 rounded-md border border-border p-2 bg-white"
              />
              {secret && (
                <code className="text-[11px] font-mono bg-muted px-2 py-1 rounded">{secret}</code>
              )}
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="otp">Código de 6 dígitos</Label>
            <Input
              id="otp"
              inputMode="numeric"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
              placeholder="000000"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEnrollOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={verifyEnroll}
              disabled={busy || otp.length !== 6}
              className="gradient-primary text-primary-foreground"
            >
              Verificar e ativar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Deletion dialog */}
      <Dialog open={delOpen} onOpenChange={setDelOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-destructive-text">Solicitar exclusão de dados</DialogTitle>
            <DialogDescription>
              Esta ação não pode ser desfeita após aprovação. Seu acesso será encerrado e os dados
              pessoais anonimizados.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="reason">Motivo (opcional)</Label>
              <Textarea
                id="reason"
                value={delReason}
                onChange={(e) => setDelReason(e.target.value)}
                maxLength={500}
                rows={3}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm">
                Para confirmar, digite <strong>EXCLUIR</strong>
              </Label>
              <Input
                id="confirm"
                value={delConfirm}
                onChange={(e) => setDelConfirm(e.target.value)}
                placeholder="EXCLUIR"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDelOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              className="bg-destructive-action text-white hover:bg-destructive-action/90"
              onClick={submitDeletion}
              disabled={busy}
            >
              Enviar solicitação
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
