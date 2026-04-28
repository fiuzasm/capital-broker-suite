import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Shield, Trash2, Mail, Calendar, Check, X, Clock } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { fmtDate } from "@/lib/format";

export const Route = createFileRoute("/_app/users")({ component: UsersPage });

type UserRow = {
  id: string;
  email: string | null;
  full_name: string | null;
  phone: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  roles: string[];
  approval_status: "pending" | "approved" | "rejected";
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

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("admin-users", {
        body: { action: "list" },
      });
      if (error) throw error;
      return data as { users: UserRow[] };
    },
    enabled: role === "admin",
  });

  if (loading) return <PageContainer><div className="text-center py-20 text-muted-foreground">Carregando...</div></PageContainer>;
  if (role !== "admin") return <Navigate to="/dashboard" />;

  const users = data?.users ?? [];

  const setRole = async (userId: string, newRole: string) => {
    const { error } = await supabase.functions.invoke("admin-users", {
      body: { action: "set_role", user_id: userId, role: newRole },
    });
    if (error) return toast.error(error.message);
    toast.success("Permissão atualizada");
    qc.invalidateQueries({ queryKey: ["admin-users"] });
  };

  const removeUser = async (u: UserRow) => {
    if (!confirm(`Excluir definitivamente "${u.email}"? Esta ação é irreversível.`)) return;
    const { error } = await supabase.functions.invoke("admin-users", {
      body: { action: "delete_user", user_id: u.id },
    });
    if (error) return toast.error(error.message);
    toast.success("Usuário removido");
    qc.invalidateQueries({ queryKey: ["admin-users"] });
  };

  const approveUser = async (u: UserRow) => {
    const { error } = await supabase.functions.invoke("admin-users", {
      body: { action: "approve_user", user_id: u.id },
    });
    if (error) return toast.error(error.message);
    toast.success(`${u.email} aprovado`);
    qc.invalidateQueries({ queryKey: ["admin-users"] });
  };

  const rejectUser = async (u: UserRow) => {
    if (!confirm(`Rejeitar acesso de "${u.email}"? O usuário não poderá entrar.`)) return;
    const { error } = await supabase.functions.invoke("admin-users", {
      body: { action: "reject_user", user_id: u.id },
    });
    if (error) return toast.error(error.message);
    toast.success("Acesso rejeitado");
    qc.invalidateQueries({ queryKey: ["admin-users"] });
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
            <strong className="text-foreground">Como funcionam os papéis:</strong> <strong>Administrador</strong> tem acesso total e gerencia usuários.
            <strong> Gerente</strong> vê todos os leads e equipe, mas não gerencia acessos. <strong>Corretor</strong> vê apenas os próprios leads.
          </div>
        </div>
      </Card>

      <Card className="border-border/60 shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60">
              <tr className="text-xs uppercase tracking-wider text-muted-foreground">
                <th className="text-left py-3 px-4 font-semibold">Usuário</th>
                <th className="text-left py-3 px-4 font-semibold">Cadastro</th>
                <th className="text-left py-3 px-4 font-semibold">Último acesso</th>
                <th className="text-left py-3 px-4 font-semibold">Permissão</th>
                <th className="py-3 px-4"></th>
              </tr>
            </thead>
            <tbody>
              {isLoading && <tr><td colSpan={5} className="py-12 text-center text-muted-foreground">Carregando usuários...</td></tr>}
              {error && <tr><td colSpan={5} className="py-12 text-center text-destructive">Erro: {(error as Error).message}</td></tr>}
              {!isLoading && users.length === 0 && (
                <tr><td colSpan={5} className="py-12 text-center text-muted-foreground">Nenhum usuário encontrado</td></tr>
              )}
              {users.map((u) => {
                const currentRole = u.roles[0] ?? "corretor";
                const isMe = u.id === me?.id;
                return (
                  <tr key={u.id} className="border-b last:border-0 hover:bg-accent/40 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-medium">{u.full_name || "(sem nome)"}</div>
                      <div className="text-xs text-muted-foreground flex items-center gap-1">
                        <Mail className="h-3 w-3" /> {u.email}
                        {isMe && <span className="ml-2 text-[10px] uppercase font-bold text-primary">você</span>}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-muted-foreground text-xs">
                      <div className="flex items-center gap-1"><Calendar className="h-3 w-3" /> {fmtDate(u.created_at)}</div>
                    </td>
                    <td className="py-3 px-4 text-muted-foreground text-xs">
                      {u.last_sign_in_at ? fmtDate(u.last_sign_in_at) : "Nunca"}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] font-bold uppercase px-2 py-1 rounded-full ${ROLE_STYLE[currentRole] ?? "bg-muted"}`}>
                          {ROLE_LABEL[currentRole] ?? currentRole}
                        </span>
                        <Select value={currentRole} onValueChange={(v) => setRole(u.id, v)} disabled={isMe}>
                          <SelectTrigger className="w-36 h-8"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="admin">Administrador</SelectItem>
                            <SelectItem value="gerente">Gerente</SelectItem>
                            <SelectItem value="corretor">Corretor</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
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
