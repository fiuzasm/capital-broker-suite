import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { Trash2, AlertTriangle } from "lucide-react";

export const Route = createFileRoute("/_app/settings/account")({ component: AccountSettings });

function AccountSettings() {
  const { user } = useAuth();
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
    loadDeletion();
  }, [user?.id]);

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

  return (
    <div className="container max-w-3xl mx-auto p-6 space-y-6">
      <PageHeader title="Minha conta" description="Segurança da conta e dados pessoais (LGPD)." />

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
