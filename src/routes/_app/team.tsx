import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UserPlus, Trash2, Mail, Users, Clock } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { fmtDate } from "@/lib/format";

export const Route = createFileRoute("/_app/team")({ component: TeamPage });

type Member = {
  id: string;
  member_user_id: string;
  email: string | null;
  full_name: string | null;
  approval_status: "pending" | "approved" | "rejected";
  created_at: string;
};

function TeamPage() {
  const qc = useQueryClient();
  const { role, loading } = useAuth();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["broker-team"],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("broker-team", {
        body: { action: "list" },
      });
      if (error) throw error;
      return data as {
        members: Member[];
        broker: { id: string; full_name: string; email: string };
      };
    },
    enabled: role === "corretor",
  });

  if (loading)
    return (
      <PageContainer>
        <div className="text-center py-20 text-muted-foreground">Carregando...</div>
      </PageContainer>
    );
  if (role !== "corretor") return <Navigate to="/dashboard" />;

  const members = data?.members ?? [];

  const invite = async () => {
    if (!email.trim()) return toast.error("Informe o e-mail do funcionário");
    setSubmitting(true);
    const { error } = await supabase.functions.invoke("broker-team", {
      body: { action: "invite", email: email.trim(), full_name: name.trim() },
    });
    setSubmitting(false);
    if (error) return toast.error(error.message);
    toast.success("Vínculo registrado. O acesso depende da aprovação da conta.");
    setEmail("");
    setName("");
    qc.invalidateQueries({ queryKey: ["broker-team"] });
  };

  const remove = async (m: Member) => {
    if (!confirm(`Remover acesso de "${m.email ?? m.full_name}" da sua equipe?`)) return;
    const { error } = await supabase.functions.invoke("broker-team", {
      body: { action: "remove", member_user_id: m.member_user_id },
    });
    if (error) return toast.error(error.message);
    toast.success("Funcionário removido da equipe");
    qc.invalidateQueries({ queryKey: ["broker-team"] });
  };

  return (
    <PageContainer>
      <PageHeader
        title="Minha equipe"
        description="Convide funcionários para acessar e gerenciar os seus leads."
      />

      <Card className="p-5 mb-4 border-border/60 shadow-card">
        <div className="flex items-center gap-2 mb-3">
          <UserPlus className="h-4 w-4 text-gold-text" />
          <h3 className="font-semibold text-primary text-sm">Convidar funcionário</h3>
        </div>
        <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <div>
            <Label className="text-xs">Nome (opcional)</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nome completo"
            />
          </div>
          <div>
            <Label className="text-xs">E-mail</Label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="funcionario@exemplo.com"
            />
          </div>
          <Button
            onClick={invite}
            disabled={submitting}
            className="gradient-primary text-primary-foreground"
          >
            {submitting ? "Enviando..." : "Convidar"}
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground mt-3">
          Para o primeiro acesso, oriente o funcionário a usar a recuperação de senha. O acesso à
          equipe depende da aprovação da conta.
        </p>
      </Card>

      <Card className="border-border/60 shadow-card overflow-hidden">
        <div className="p-4 border-b flex items-center gap-2">
          <Users className="h-4 w-4 text-muted-foreground" />
          <h3 className="font-semibold text-sm">Funcionários ({members.length})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60">
              <tr className="text-xs uppercase tracking-wider text-muted-foreground">
                <th className="text-left py-3 px-4 font-semibold">Funcionário</th>
                <th className="text-left py-3 px-4 font-semibold">Status</th>
                <th className="text-left py-3 px-4 font-semibold">Adicionado em</th>
                <th className="py-3 px-4"></th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-muted-foreground">
                    Carregando...
                  </td>
                </tr>
              )}
              {error && (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-destructive">
                    Erro: {(error as Error).message}
                  </td>
                </tr>
              )}
              {!isLoading && members.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-muted-foreground">
                    Nenhum funcionário ainda. Convide o primeiro acima.
                  </td>
                </tr>
              )}
              {members.map((m) => {
                const badge =
                  m.approval_status === "approved"
                    ? "bg-emerald-500/15 text-emerald-700"
                    : m.approval_status === "rejected"
                      ? "bg-destructive/15 text-destructive"
                      : "bg-gold/15 text-gold-text";
                const statusLabel =
                  m.approval_status === "approved"
                    ? "Ativo"
                    : m.approval_status === "rejected"
                      ? "Rejeitado"
                      : "Aguardando aprovação";
                return (
                  <tr key={m.id} className="border-b last:border-0 hover:bg-accent/40">
                    <td className="py-3 px-4">
                      <div className="font-medium">{m.full_name || "(sem nome)"}</div>
                      <div className="text-xs text-muted-foreground flex items-center gap-1">
                        <Mail className="h-3 w-3" /> {m.email ?? "—"}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-1 rounded-full inline-flex items-center gap-1 ${badge}`}
                      >
                        {m.approval_status === "pending" && <Clock className="h-3 w-3" />}
                        {statusLabel}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-muted-foreground">
                      {fmtDate(m.created_at)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => remove(m)}
                        className="text-destructive hover:text-destructive"
                        title="Remover da equipe"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </PageContainer>
  );
}
