import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminStepUp, useAdminAuthorization } from "@/components/AdminStepUp";
import { PageHeader } from "@/components/PageHeader";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { ShieldCheck, LogIn, Trash2, UserCog, Search, Check, X } from "lucide-react";

export const Route = createFileRoute("/_app/settings/access-logs")({ component: AccessLogsPage });

type LogRow = {
  id: string;
  user_id: string | null;
  actor_email: string | null;
  event_type: string;
  target_user_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  metadata: any;
  created_at: string;
};

type DeletionRow = {
  id: string;
  user_id: string;
  user_email: string | null;
  reason: string | null;
  status: string;
  requested_at: string;
  reviewed_at: string | null;
  review_notes: string | null;
};

const EVENT_LABELS: Record<string, { label: string; icon: any; color: string }> = {
  login: { label: "Login", icon: LogIn, color: "bg-success/15 text-success-text" },
  logout: { label: "Logout", icon: LogIn, color: "bg-muted text-muted-foreground" },
  user_approved: {
    label: "Usuário aprovado",
    icon: Check,
    color: "bg-success/15 text-success-text",
  },
  user_rejected: {
    label: "Usuário rejeitado",
    icon: X,
    color: "bg-destructive/15 text-destructive",
  },
  role_changed: { label: "Papel alterado", icon: UserCog, color: "bg-gold/20 text-foreground" },
  data_deletion_requested: {
    label: "Pedido LGPD",
    icon: Trash2,
    color: "bg-warning/15 text-warning-text",
  },
  data_deletion_approved: {
    label: "Exclusão aprovada",
    icon: Trash2,
    color: "bg-destructive/15 text-destructive",
  },
  data_deletion_rejected: {
    label: "Exclusão rejeitada",
    icon: X,
    color: "bg-muted text-muted-foreground",
  },
};

function AccessLogsPage() {
  const { role, user } = useAuth();
  const authorization = useAdminAuthorization();
  const canRead =
    role === "admin" &&
    authorization.isFetchedAfterMount &&
    authorization.data === true &&
    !authorization.isError;
  const [filter, setFilter] = useState("");
  const audit = useQuery({
    queryKey: ["account-audit", user?.id],
    enabled: canRead,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const [logs, requests] = await Promise.all([
        supabase
          .from("access_logs")
          .select("*")
          .order("created_at", { ascending: false })
          .order("id")
          .limit(500)
          .abortSignal(signal),
        supabase
          .from("data_deletion_requests")
          .select("*")
          .order("requested_at", { ascending: false })
          .order("id")
          .abortSignal(signal),
      ]);
      if (logs.error || requests.error) throw logs.error ?? requests.error;
      return { logs: logs.data as LogRow[], requests: requests.data as DeletionRow[] };
    },
  });

  async function reviewRequest(id: string, action: "approve" | "reject") {
    const fn = action === "approve" ? "admin_approve_deletion" : "admin_reject_deletion";
    const { error } = await supabase.rpc(fn, { _request_id: id, _notes: undefined });
    if (error) return toast.error("Não foi possível revisar a solicitação.");
    toast.success(action === "approve" ? "Exclusão aprovada e executada" : "Solicitação rejeitada");
    void audit.refetch();
  }

  if (role !== "admin") {
    return (
      <div className="container max-w-3xl mx-auto p-6">
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Acesso restrito a administradores.
          </CardContent>
        </Card>
      </div>
    );
  }

  if (authorization.isError) {
    return (
      <div className="p-6" role="alert">
        Não foi possível confirmar o acesso administrativo.{" "}
        <Button onClick={() => void authorization.refetch()}>Tentar novamente</Button>
      </div>
    );
  }
  if (!authorization.isFetchedAfterMount || authorization.isPending) {
    return (
      <p role="status" className="p-6">
        Aguardando confirmação do acesso administrativo.
      </p>
    );
  }
  if (!authorization.data) {
    return (
      <div className="p-6">
        <AdminStepUp onVerified={() => void authorization.refetch()} />
      </div>
    );
  }

  if (audit.isError) {
    return (
      <div className="p-6" role="alert">
        Auditoria indisponível.{" "}
        <Button onClick={() => void audit.refetch()}>Tentar novamente</Button>
      </div>
    );
  }
  const { logs = [], requests = [] } = audit.data ?? {};
  const loading = audit.isPending;
  const filtered = logs.filter((l) => {
    if (!filter) return true;
    const f = filter.toLowerCase();
    return (
      (l.actor_email ?? "").toLowerCase().includes(f) ||
      (l.event_type ?? "").toLowerCase().includes(f) ||
      (l.ip_address ?? "").toLowerCase().includes(f)
    );
  });
  const pendingRequests = requests.filter((r) => r.status === "pending");

  return (
    <div className="container max-w-7xl mx-auto p-6 space-y-6">
      <PageHeader
        title="Auditoria & LGPD"
        description="Logs de acesso, ações sensíveis e solicitações de exclusão de dados (LGPD)."
      />

      <Tabs defaultValue="logs">
        <TabsList>
          <TabsTrigger value="logs">Logs de acesso ({logs.length})</TabsTrigger>
          <TabsTrigger value="requests">
            Pedidos LGPD{" "}
            {pendingRequests.length > 0 && (
              <Badge variant="destructive" className="ml-2">
                {pendingRequests.length}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="logs" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Eventos recentes (últimos 500)</CardTitle>
              <CardDescription>
                Login, logout, aprovação/rejeição de usuários, mudança de papel e exclusões LGPD.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="relative mb-4 max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  aria-label="Filtrar logs de acesso"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Filtrar por email, evento, IP..."
                  className="pl-9"
                />
              </div>
              <div className="border border-border rounded-md overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Quando</TableHead>
                      <TableHead>Evento</TableHead>
                      <TableHead>Ator</TableHead>
                      <TableHead>Alvo</TableHead>
                      <TableHead>IP</TableHead>
                      <TableHead>Navegador</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loading ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                          Carregando...
                        </TableCell>
                      </TableRow>
                    ) : filtered.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                          Nenhum registro.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filtered.map((l) => {
                        const meta = EVENT_LABELS[l.event_type] ?? {
                          label: l.event_type,
                          icon: ShieldCheck,
                          color: "bg-muted text-muted-foreground",
                        };
                        const Icon = meta.icon;
                        const targetEmail = l.metadata?.target_email as string | undefined;
                        return (
                          <TableRow key={l.id}>
                            <TableCell className="text-xs whitespace-nowrap">
                              {new Date(l.created_at).toLocaleString("pt-BR")}
                            </TableCell>
                            <TableCell>
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${meta.color}`}
                              >
                                <Icon className="h-3 w-3" /> {meta.label}
                              </span>
                            </TableCell>
                            <TableCell className="text-sm">
                              {l.actor_email ?? <span className="text-muted-foreground">—</span>}
                            </TableCell>
                            <TableCell className="text-sm">
                              {targetEmail ?? <span className="text-muted-foreground">—</span>}
                            </TableCell>
                            <TableCell className="text-xs font-mono">
                              {l.ip_address ?? <span className="text-muted-foreground">—</span>}
                            </TableCell>
                            <TableCell
                              className="text-xs text-muted-foreground max-w-[260px] truncate"
                              title={l.user_agent ?? undefined}
                            >
                              {l.user_agent ?? "—"}
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="requests">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Solicitações de exclusão (LGPD)</CardTitle>
              <CardDescription>
                Ao aprovar, os dados pessoais do usuário são anonimizados; o histórico operacional é
                preservado.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="border border-border rounded-md overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Solicitado em</TableHead>
                      <TableHead>Usuário</TableHead>
                      <TableHead>Motivo</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {requests.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                          Nenhuma solicitação.
                        </TableCell>
                      </TableRow>
                    ) : (
                      requests.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="text-xs whitespace-nowrap">
                            {new Date(r.requested_at).toLocaleString("pt-BR")}
                          </TableCell>
                          <TableCell className="text-sm">{r.user_email ?? r.user_id}</TableCell>
                          <TableCell
                            className="text-sm max-w-[320px] truncate"
                            title={r.reason ?? undefined}
                          >
                            {r.reason ?? <span className="text-muted-foreground">—</span>}
                          </TableCell>
                          <TableCell>
                            {r.status === "pending" && (
                              <Badge
                                variant="outline"
                                className="border-warning/40 text-warning-text"
                              >
                                Pendente
                              </Badge>
                            )}
                            {r.status === "approved" && (
                              <Badge className="bg-destructive/15 text-destructive hover:bg-destructive/15">
                                Executada
                              </Badge>
                            )}
                            {r.status === "rejected" && <Badge variant="outline">Rejeitada</Badge>}
                          </TableCell>
                          <TableCell className="text-right">
                            {r.status === "pending" ? (
                              <div className="flex justify-end gap-2">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => reviewRequest(r.id, "reject")}
                                >
                                  Rejeitar
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  onClick={() => reviewRequest(r.id, "approve")}
                                >
                                  Aprovar e excluir
                                </Button>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                {r.reviewed_at
                                  ? new Date(r.reviewed_at).toLocaleDateString("pt-BR")
                                  : ""}
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
