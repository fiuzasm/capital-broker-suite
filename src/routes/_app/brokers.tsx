import { readAllRows } from "@/lib/read-all-rows";
import { QueryFeedback } from "@/components/QueryFeedback";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { fmtBRL } from "@/lib/format";
import { Plus, Mail, Phone, MapPin, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";

export const Route = createFileRoute("/_app/brokers")({ component: BrokersPage });

type Broker = {
  id?: string;
  full_name: string;
  email: string;
  phone?: string | null;
  city?: string | null;
  commission_percent: number;
  status: "ativo" | "inativo";
};

const EMPTY: Broker = {
  full_name: "",
  email: "",
  phone: "",
  city: "",
  commission_percent: 1.5,
  status: "ativo",
};

function BrokersPage() {
  const qc = useQueryClient();
  const { role } = useAuth();
  const isAdmin = role === "admin" || role === "gerente";
  const [editing, setEditing] = useState<Broker | null>(null);
  const [open, setOpen] = useState(false);

  const roster = useQuery({
    retry: false,
    networkMode: "always",
    queryKey: ["brokers-page"],
    queryFn: async ({ signal }) => {
      const [brokers, leads, commissions] = await Promise.all([
        readAllRows((after, limit) => {
          const query = supabase.from("brokers").select("*");
          return (after ? query.gt("id", after) : query)
            .order("id")
            .limit(limit)
            .abortSignal(signal)
            .retry(false);
        }),
        readAllRows((after, limit) => {
          const query = supabase.from("leads").select("id,broker_id,status,desired_credit");
          return (after ? query.gt("id", after) : query)
            .order("id")
            .limit(limit)
            .abortSignal(signal)
            .retry(false);
        }),
        readAllRows((after, limit) => {
          const query = supabase.from("commissions").select("id,broker_id,amount");
          return (after ? query.gt("id", after) : query)
            .order("id")
            .limit(limit)
            .abortSignal(signal)
            .retry(false);
        }),
      ]);
      brokers.sort((a, b) => a.full_name.localeCompare(b.full_name, "pt-BR"));
      return { brokers, leads, commissions };
    },
  });

  if (roster.isPending || roster.isError) {
    return (
      <PageContainer>
        <PageHeader title="Corretores" />
        <QueryFeedback error={roster.error} onRetry={() => void roster.refetch()} />
      </PageContainer>
    );
  }
  const { brokers, leads, commissions } = roster.data;

  const handleOpenNew = () => {
    setEditing({ ...EMPTY });
    setOpen(true);
  };
  const handleEdit = (b: Broker) => {
    setEditing({ ...b });
    setOpen(true);
  };

  const handleSave = async () => {
    if (!editing) return;
    if (!editing.full_name || !editing.email) {
      toast.error("Nome e e-mail são obrigatórios");
      return;
    }
    const { id, full_name, email, phone, city, status, commission_percent } = editing;
    const fields = { full_name, email, phone, city, status, commission_percent };
    if (id) {
      const { error } = await supabase.from("brokers").update(fields).eq("id", id);
      if (error) return toast.error(error.message);
      toast.success("Corretor atualizado");
    } else {
      const { error } = await supabase.from("brokers").insert(fields);
      if (error) return toast.error(error.message);
      toast.success("Corretor criado");
    }
    setOpen(false);
    setEditing(null);
    qc.invalidateQueries({ queryKey: ["brokers-page"] });
  };

  const handleDelete = async (b: Broker) => {
    if (!b.id) return;
    if (!confirm(`Remover corretor "${b.full_name}"? Leads vinculados ficarão sem corretor.`))
      return;
    const { error } = await supabase.from("brokers").delete().eq("id", b.id);
    if (error) return toast.error(error.message);
    toast.success("Corretor removido");
    qc.invalidateQueries({ queryKey: ["brokers-page"] });
  };

  return (
    <PageContainer>
      <PageHeader
        title="Corretores"
        description={`${brokers.length} corretores cadastrados`}
        actions={
          isAdmin ? (
            <Button
              onClick={handleOpenNew}
              className="gradient-primary text-primary-foreground shadow-elegant"
            >
              <Plus className="h-4 w-4 mr-2" />
              Novo Corretor
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {brokers.map((b: any) => {
          const blLeads = leads.filter((l) => l.broker_id === b.id);
          const aprov = blLeads.filter((l) =>
            ["aprovado", "contrato_emitido", "pago"].includes(l.status as string),
          ).length;
          const com = commissions
            .filter((c) => c.broker_id === b.id)
            .reduce((s, c) => s + Number(c.amount || 0), 0);
          const conv = blLeads.length ? (aprov / blLeads.length) * 100 : 0;
          return (
            <Card
              key={b.id}
              className="p-5 shadow-card hover:shadow-elegant transition-all border-border/60"
            >
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 rounded-full gradient-primary text-primary-foreground flex items-center justify-center font-bold text-sm shadow-elegant">
                    {b.full_name
                      .split(" ")
                      .slice(0, 2)
                      .map((s: string) => s[0])
                      .join("")}
                  </div>
                  <div>
                    <div className="font-bold text-primary">{b.full_name}</div>
                    <div className="text-xs text-muted-foreground">
                      Comissão: {b.commission_percent}%
                    </div>
                  </div>
                </div>
                <span
                  className={`text-[10px] font-bold uppercase px-2 py-1 rounded-full ${
                    b.status === "ativo"
                      ? "bg-success/10 text-success-text"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {b.status}
                </span>
              </div>

              <div className="space-y-1.5 text-xs text-muted-foreground mb-4">
                <div className="flex items-center gap-2">
                  <Mail className="h-3 w-3" />
                  {b.email}
                </div>
                {b.phone && (
                  <div className="flex items-center gap-2">
                    <Phone className="h-3 w-3" />
                    {b.phone}
                  </div>
                )}
                {b.city && (
                  <div className="flex items-center gap-2">
                    <MapPin className="h-3 w-3" />
                    {b.city}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Leads
                  </div>
                  <div className="font-bold text-primary">{blLeads.length}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Aprov.
                  </div>
                  <div className="font-bold text-success-text">{aprov}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Conv.
                  </div>
                  <div className="font-bold text-gold-text">{conv.toFixed(0)}%</div>
                </div>
              </div>
              <div className="mt-3 pt-3 border-t">
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Comissão gerada
                </div>
                <div className="font-bold text-lg text-primary">{fmtBRL(com)}</div>
              </div>

              {isAdmin && (
                <div className="flex gap-2 mt-4 pt-3 border-t">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={() => handleEdit(b)}
                  >
                    <Pencil className="h-3.5 w-3.5 mr-1.5" /> Editar
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleDelete(b)}
                    className="text-destructive hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Editar corretor" : "Novo corretor"}</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-3">
              <div>
                <Label>Nome completo *</Label>
                <Input
                  value={editing.full_name}
                  onChange={(e) => setEditing({ ...editing, full_name: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>E-mail *</Label>
                  <Input
                    type="email"
                    value={editing.email}
                    onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Telefone</Label>
                  <Input
                    value={editing.phone ?? ""}
                    onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Cidade</Label>
                  <Input
                    value={editing.city ?? ""}
                    onChange={(e) => setEditing({ ...editing, city: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Comissão (%)</Label>
                  <Input
                    type="number"
                    step="0.1"
                    value={editing.commission_percent}
                    onChange={(e) =>
                      setEditing({ ...editing, commission_percent: Number(e.target.value) })
                    }
                  />
                </div>
              </div>
              <div>
                <Label>Status</Label>
                <Select
                  value={editing.status}
                  onValueChange={(v: any) => setEditing({ ...editing, status: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ativo">Ativo</SelectItem>
                    <SelectItem value="inativo">Inativo</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSave} className="gradient-primary text-primary-foreground">
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
