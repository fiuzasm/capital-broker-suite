import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, CheckCircle2, Circle, Clock, AlertCircle } from "lucide-react";
import { fmtDate } from "@/lib/format";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/tasks")({ component: TasksPage });

const PRIORITY_COLORS: Record<string, string> = {
  baixa: "bg-muted text-muted-foreground",
  media: "bg-amber-500/15 text-amber-700",
  alta: "bg-destructive/15 text-destructive",
};

const STATUS_ICON: Record<string, any> = {
  pendente: Circle,
  em_andamento: Clock,
  concluida: CheckCircle2,
  cancelada: AlertCircle,
};

function TasksPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<"todas" | "minhas" | "atrasadas">("todas");

  const { data: tasks = [] } = useQuery({
    queryKey: ["tasks"],
    queryFn: async () => {
      const { data } = await supabase
        .from("tasks")
        .select("*, leads(client_name)")
        .order("due_at", { ascending: true, nullsFirst: false });
      return data ?? [];
    },
  });

  const { data: leads = [] } = useQuery({
    queryKey: ["tasks-leads"],
    queryFn: async () => {
      const { data } = await supabase.from("leads").select("id, client_name").order("client_name");
      return data ?? [];
    },
  });

  const { data: profiles = [] } = useQuery({
    queryKey: ["tasks-profiles"],
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("id, full_name");
      return data ?? [];
    },
  });

  const filtered = tasks.filter((t: any) => {
    if (filter === "minhas") return t.assigned_to === user?.id;
    if (filter === "atrasadas") return t.due_at && new Date(t.due_at) < new Date() && t.status !== "concluida" && t.status !== "cancelada";
    return true;
  });

  async function toggleStatus(t: any) {
    const newStatus = t.status === "concluida" ? "pendente" : "concluida";
    const { error } = await supabase.from("tasks").update({
      status: newStatus,
      completed_at: newStatus === "concluida" ? new Date().toISOString() : null,
    }).eq("id", t.id);
    if (error) toast.error(error.message);
    else qc.invalidateQueries({ queryKey: ["tasks"] });
  }

  return (
    <PageContainer>
      <PageHeader
        title="Tarefas & Lembretes"
        description="Atividades por proposta com responsável e prazo"
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="gradient-primary text-primary-foreground shadow-elegant">
                <Plus className="h-4 w-4 mr-2" /> Nova tarefa
              </Button>
            </DialogTrigger>
            <NewTaskDialog leads={leads} profiles={profiles} onClose={() => { setOpen(false); qc.invalidateQueries({ queryKey: ["tasks"] }); }} />
          </Dialog>
        }
      />

      <div className="flex gap-2 mb-4">
        {(["todas", "minhas", "atrasadas"] as const).map((f) => (
          <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} onClick={() => setFilter(f)}>
            {f === "todas" ? "Todas" : f === "minhas" ? "Minhas" : "Atrasadas"}
          </Button>
        ))}
      </div>

      <Card className="border-border/60 shadow-card">
        {filtered.length === 0 ? (
          <div className="py-16 text-center text-muted-foreground">Nenhuma tarefa</div>
        ) : (
          <div className="divide-y">
            {filtered.map((t: any) => {
              const Icon = STATUS_ICON[t.status] ?? Circle;
              const overdue = t.due_at && new Date(t.due_at) < new Date() && t.status !== "concluida";
              const profile = profiles.find((p: any) => p.id === t.assigned_to);
              return (
                <div key={t.id} className="flex items-center gap-3 p-4 hover:bg-accent/30 transition-colors">
                  <button onClick={() => toggleStatus(t)} className="flex-shrink-0">
                    <Icon className={cn("h-5 w-5", t.status === "concluida" ? "text-green-600" : "text-muted-foreground")} />
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={cn("font-medium", t.status === "concluida" && "line-through text-muted-foreground")}>{t.title}</span>
                      <span className={cn("text-[10px] uppercase font-bold px-1.5 py-0.5 rounded", PRIORITY_COLORS[t.priority])}>{t.priority}</span>
                    </div>
                    <div className="text-xs text-muted-foreground flex items-center gap-3 mt-0.5">
                      {t.leads && (
                        <Link to="/leads/$id" params={{ id: t.lead_id }} className="hover:text-primary">
                          {(t.leads as any).client_name}
                        </Link>
                      )}
                      {profile && <span>· {(profile as any).full_name}</span>}
                      {t.due_at && <span className={overdue ? "text-destructive font-semibold" : ""}>· vence {fmtDate(t.due_at)}</span>}
                    </div>
                    {t.description && <div className="text-xs text-muted-foreground mt-1">{t.description}</div>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </PageContainer>
  );
}

function NewTaskDialog({ leads, profiles, onClose }: { leads: any[]; profiles: any[]; onClose: () => void }) {
  const { user } = useAuth();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [leadId, setLeadId] = useState<string>("");
  const [assignedTo, setAssignedTo] = useState<string>(user?.id ?? "");
  const [dueAt, setDueAt] = useState("");
  const [priority, setPriority] = useState("media");

  async function submit() {
    if (!title.trim()) return toast.error("Título obrigatório");
    const { error } = await supabase.from("tasks").insert({
      title, description: description || null,
      lead_id: leadId || null,
      assigned_to: assignedTo || null,
      created_by: user?.id ?? null,
      due_at: dueAt ? new Date(dueAt).toISOString() : null,
      priority,
    });
    if (error) return toast.error(error.message);
    toast.success("Tarefa criada");
    onClose();
  }

  return (
    <DialogContent>
      <DialogHeader><DialogTitle>Nova tarefa</DialogTitle></DialogHeader>
      <div className="space-y-3">
        <Input placeholder="Título" value={title} onChange={(e) => setTitle(e.target.value)} />
        <Textarea placeholder="Descrição (opcional)" value={description} onChange={(e) => setDescription(e.target.value)} />
        <Select value={leadId} onValueChange={setLeadId}>
          <SelectTrigger><SelectValue placeholder="Vincular a um cliente (opcional)" /></SelectTrigger>
          <SelectContent>{leads.map((l) => <SelectItem key={l.id} value={l.id}>{l.client_name}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={assignedTo} onValueChange={setAssignedTo}>
          <SelectTrigger><SelectValue placeholder="Responsável" /></SelectTrigger>
          <SelectContent>{profiles.map((p) => <SelectItem key={p.id} value={p.id}>{p.full_name}</SelectItem>)}</SelectContent>
        </Select>
        <div className="grid grid-cols-2 gap-3">
          <Input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
          <Select value={priority} onValueChange={setPriority}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="baixa">Baixa</SelectItem>
              <SelectItem value="media">Média</SelectItem>
              <SelectItem value="alta">Alta</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button onClick={submit} className="w-full gradient-primary text-primary-foreground">Criar tarefa</Button>
      </div>
    </DialogContent>
  );
}
