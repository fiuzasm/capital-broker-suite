import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Shield, Trash2, Mail, Calendar, Check, X, Clock } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { AdminStepUp, useAdminAuthorization } from "@/components/AdminStepUp";
import { fmtDate } from "@/lib/format";

export const Route = createFileRoute("/_app/users")({ component: UsersPage });

type UserList = { users: UserRow[]; nextPage: number | null };

type UserRow = {
  id: string;
  email: string | null;
  full_name: string | null;
  phone: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  roles: string[];
  approval_status: "pending" | "approved" | "rejected" | null;
  approved_at: string | null;
};

const ROLE_LABEL: Record<string, string> = {
  admin: "Administrador",
  gerente: "Gerente",
  corretor: "Corretor",
};

const ROLE_STYLE: Record<string, string> = {
  admin: "bg-primary text-primary-foreground",
  gerente: "bg-gold text-gold-foreground",
  corretor: "bg-secondary text-secondary-foreground",
};

function UsersPage() {
  const qc = useQueryClient();
  const { role, user: me, loading } = useAuth();
  const authorization = useAdminAuthorization();

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-users", me?.id],
    queryFn: async () => {
      const users: UserRow[] = [];
      let page: number | null = 1;
      while (page !== null) {
        const response: { data: UserList | null; error: Error | null } =
          await supabase.functions.invoke<UserList>("admin-users", {
            body: { action: "list", page },
          });
        if (response.error || !response.data)
          throw response.error ?? new Error("Lista indisponível");
        users.push(...response.data.users);
        page =
          response.data.nextPage && response.data.nextPage > page ? response.data.nextPage : null;
      }
      return { users };
    },
    enabled: authorization.data === true,
  });

  if (loading)
    return (
      <PageContainer>
        <div className="text-center py-20 text-muted-foreground">Carregando...</div>
      </PageContainer>
    );
  if (role !== "admin") return <Navigate to="/dashboard" />;

  if (authorization.isPending || authorization.isError) {
    return (
      <PageContainer>
        <p role="status">Aguardando confirmação do acesso administrativo.</p>
      </PageContainer>
    );
  }
  if (!authorization.data) {
    return (
      <PageContainer>
        <AdminStepUp onVerified={() => void authorization.refetch()} />
      </PageContainer>
    );
  }

  const users = data?.users ?? [];

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ["admin-users"] });
    // Atualiza ranking e listagens de corretores em todo o app
    qc.invalidateQueries({ queryKey: ["brokers-page"] });
    qc.invalidateQueries({ queryKey: ["brokers-all"] });
    qc.invalidateQueries({ queryKey: ["leads-for-brokers"] });
    qc.invalidateQueries({ queryKey: ["commissions-for-brokers"] });
    qc.invalidateQueries({ queryKey: ["leads-all"] });
    qc.invalidateQueries({ queryKey: ["commissions-all"] });
  };

  const setRole = async (userId: string, newRole: string) => {
    const { error } = await supabase.functions.invoke("admin-users", {
      body: { action: "set_role", user_id: userId, role: newRole },
    });
    if (error) return toast.error(error.message);
    toast.success("Permissão atualizada");
    refreshAll();
  };

  const removeUser = async (u: UserRow) => {
    if (!confirm(`Excluir definitivamente "${u.email}"? Esta ação é irreversível.`)) return;
    const { error } = await supabase.functions.invoke("admin-users", {
      body: { action: "delete_user", user_id: u.id },
    });
    if (error) return toast.error(error.message);
    toast.success("Usuário removido");
    refreshAll();
  };

  const approveUser = async (u: UserRow) => {
    // RPC com SECURITY DEFINER + checagem interna de admin
    const { error } = await supabase.rpc("admin_approve_user", { _target_user_id: u.id });
    if (error) return toast.error(error.message);
    toast.success(`${u.email} aprovado`);
    refreshAll();
  };

  const rejectUser = async (u: UserRow) => {
    if (!confirm(`Rejeitar acesso de "${u.email}"? O usuário não poderá entrar.`)) return;
    const { error } = await supabase.rpc("admin_reject_user", { _target_user_id: u.id });
    if (error) return toast.error(error.message);
    toast.success("Acesso rejeitado");
    refreshAll();
  };

  const pendingUsers = users.filter((u) => u.approval_status === "pending");

  return (
    <PageContainer>
      <PageHeader
        title="Usuários & Permissões"
        description={`${users.length} usuários cadastrados no sistema`}
      />

      <Card className="p-4 mb-4 border-border/60 shadow-card bg-secondary/30">
        <div className="flex items-start gap-3 text-sm">
          <Shield className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
          <div className="text-muted-foreground">
            <strong className="text-foreground">Como funcionam os papéis:</strong>{" "}
            <strong>Administrador</strong> tem acesso total e gerencia usuários.
            <strong> Gerente</strong> vê todos os leads e equipe, mas não gerencia acessos.{" "}
            <strong>Corretor</strong> vê apenas os próprios leads.
          </div>
        </div>
      </Card>

      {pendingUsers.length > 0 && (
        <Card className="p-5 mb-4 border-gold/40 shadow-card bg-gold/5">
          <div className="flex items-center gap-2 mb-3">
            <Clock className="h-5 w-5 text-gold-text" />
            <h3 className="font-bold text-primary">
              {pendingUsers.length}{" "}
              {pendingUsers.length === 1 ? "cadastro aguardando" : "cadastros aguardando"} aprovação
            </h3>
          </div>
          <div className="space-y-2">
            {pendingUsers.map((u) => (
              <div
                key={u.id}
                className="flex items-center justify-between gap-3 bg-background rounded-lg p-3 border border-border/60"
              >
                <div className="min-w-0">
                  <div className="font-medium truncate">{u.full_name || "(sem nome)"}</div>
                  <div className="text-xs text-muted-foreground flex items-center gap-1 truncate">
                    <Mail className="h-3 w-3" /> {u.email}
                    <span className="ml-2">· solicitado em {fmtDate(u.created_at)}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <Button
                    size="sm"
                    onClick={() => approveUser(u)}
                    className="gradient-primary text-primary-foreground"
                  >
                    <Check className="h-4 w-4 mr-1" /> Aprovar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => rejectUser(u)}
                    className="text-destructive border-destructive/40 hover:bg-destructive/10"
                  >
                    <X className="h-4 w-4 mr-1" /> Rejeitar
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card className="border-border/60 shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60">
              <tr className="text-xs uppercase tracking-wider text-muted-foreground">
                <th className="text-left py-3 px-4 font-semibold">Usuário</th>
                <th className="text-left py-3 px-4 font-semibold">Status</th>
                <th className="text-left py-3 px-4 font-semibold">Cadastro</th>
                <th className="text-left py-3 px-4 font-semibold">Último acesso</th>
                <th className="text-left py-3 px-4 font-semibold">Permissão</th>
                <th className="py-3 px-4"></th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-muted-foreground">
                    Carregando usuários...
                  </td>
                </tr>
              )}
              {error && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-destructive">
                    Erro: {(error as Error).message}
                  </td>
                </tr>
              )}
              {!isLoading && users.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-muted-foreground">
                    Nenhum usuário encontrado
                  </td>
                </tr>
              )}
              {users.map((u) => {
                const currentRole = u.roles[0] ?? "corretor";
                const isMe = u.id === me?.id;
                const statusBadge =
                  u.approval_status === "approved"
                    ? "bg-emerald-500/15 text-emerald-700"
                    : u.approval_status === "rejected"
                      ? "bg-destructive/15 text-destructive"
                      : "bg-gold/15 text-gold-text";
                const statusLabel =
                  u.approval_status === "approved"
                    ? "Aprovado"
                    : u.approval_status === "rejected"
                      ? "Rejeitado"
                      : "Pendente";
                return (
                  <tr
                    key={u.id}
                    className="border-b last:border-0 hover:bg-accent/40 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-medium">{u.full_name || "(sem nome)"}</div>
                      <div className="text-xs text-muted-foreground flex items-center gap-1">
                        <Mail className="h-3 w-3" /> {u.email}
                        {isMe && (
                          <span className="ml-2 text-[10px] uppercase font-bold text-primary">
                            você
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-1 rounded-full ${statusBadge}`}
                      >
                        {statusLabel}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-muted-foreground text-xs">
                      <div className="flex items-center gap-1">
                        <Calendar className="h-3 w-3" /> {fmtDate(u.created_at)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-muted-foreground text-xs">
                      {u.last_sign_in_at ? fmtDate(u.last_sign_in_at) : "Nunca"}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-1 rounded-full ${ROLE_STYLE[currentRole] ?? "bg-muted"}`}
                        >
                          {ROLE_LABEL[currentRole] ?? currentRole}
                        </span>
                        <Select
                          value={currentRole}
                          onValueChange={(v) => setRole(u.id, v)}
                          disabled={isMe}
                        >
                          <SelectTrigger className="w-36 h-8">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="admin">Administrador</SelectItem>
                            <SelectItem value="gerente">Gerente</SelectItem>
                            <SelectItem value="corretor">Corretor</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {u.approval_status === "pending" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => approveUser(u)}
                            className="text-emerald-600 hover:text-emerald-700"
                            title="Aprovar"
                          >
                            <Check className="h-4 w-4" />
                          </Button>
                        )}
                        {u.approval_status !== "rejected" && !isMe && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => rejectUser(u)}
                            className="text-gold-text hover:text-gold-text"
                            title="Rejeitar"
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => removeUser(u)}
                          disabled={isMe}
                          className="text-destructive hover:text-destructive disabled:opacity-30"
                          title={isMe ? "Você não pode excluir a si mesmo" : "Excluir usuário"}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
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
