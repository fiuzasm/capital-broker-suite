import { readAllRows } from "@/lib/read-all-rows";
import { QueryFeedback } from "@/components/QueryFeedback";
import * as reactExports from "react";
import { useSensors } from "@dnd-kit/core";
import { useSensor } from "@dnd-kit/core";
import { DndContext } from "@dnd-kit/core";
import { PointerSensor } from "@dnd-kit/core";
import { useDroppable } from "@dnd-kit/core";
import { useDraggable } from "@dnd-kit/core";
import { useQueryClient } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import { useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { DialogContent } from "@/components/ui/dialog";
import { DialogHeader } from "@/components/ui/dialog";
import { DialogTitle } from "@/components/ui/dialog";
import { DialogDescription } from "@/components/ui/dialog";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover } from "@/components/ui/popover";
import { PopoverTrigger } from "@/components/ui/popover";
import { PopoverContent } from "@/components/ui/popover";
import { Command } from "@/components/ui/command";
import { CommandInput } from "@/components/ui/command";
import { CommandList } from "@/components/ui/command";
import { CommandEmpty } from "@/components/ui/command";
import { CommandGroup } from "@/components/ui/command";
import { CommandItem } from "@/components/ui/command";
import { Select } from "@/components/ui/select";
import { SelectTrigger } from "@/components/ui/select";
import { SelectValue } from "@/components/ui/select";
import { SelectContent } from "@/components/ui/select";
import { SelectItem } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatTaxId } from "@/lib/taxId";
import { startOfDay } from "date-fns";
import { isToday } from "date-fns";
import { isBefore } from "date-fns";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ListTodo } from "lucide-react";
import { Plus } from "lucide-react";
import { UsersRound } from "lucide-react";
import { UserRound } from "lucide-react";
import { Search } from "lucide-react";
import { CircleDashed } from "lucide-react";
import { Clock3 } from "lucide-react";
import { CircleCheck } from "lucide-react";
import { CircleX } from "lucide-react";
import { ChevronsUpDown } from "lucide-react";
import { Trash2 } from "lucide-react";
import { GripVertical } from "lucide-react";
import { Pencil } from "lucide-react";
import { CalendarClock } from "lucide-react";
import { ChevronLeft } from "lucide-react";
import { ChevronRight } from "lucide-react";
const COLUMNS = [
  {
    id: "pendente",
    title: "A fazer",
    description: "Aguardando início",
    icon: CircleDashed,
    tone: "bg-amber-500",
  },
  {
    id: "em_andamento",
    title: "Em andamento",
    description: "Sendo executadas",
    icon: Clock3,
    tone: "bg-blue-500",
  },
  {
    id: "concluida",
    title: "Concluídas",
    description: "Finalizadas pela equipe",
    icon: CircleCheck,
    tone: "bg-emerald-500",
  },
  {
    id: "cancelada",
    title: "Canceladas",
    description: "Sem continuidade",
    icon: CircleX,
    tone: "bg-slate-500",
  },
];
const PRIORITY = {
  baixa: {
    label: "Baixa",
    className: "bg-slate-500/10 text-slate-600 border-slate-500/20",
  },
  media: {
    label: "Média",
    className: "bg-amber-500/10 text-amber-700 dark:text-amber-200 border-amber-500/20",
  },
  alta: {
    label: "Alta",
    className: "bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/20",
  },
};
const EMPTY_DRAFT = {
  title: "",
  description: "",
  priority: "media",
  status: "pendente",
  due_at: "",
  assigned_to: "unassigned",
  lead_id: "none",
};
function toLocalInput(value) {
  if (!value) return "";
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 6e4);
  return local.toISOString().slice(0, 16);
}
function compactClientName(name) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || "Cliente sem nome";
  return `${parts[0]} ${parts[parts.length - 1]}`;
}
function TaskCard({ task, onEdit, onMove, assignee, leadName }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
    data: {
      status: task.status,
    },
  });
  const currentIndex = COLUMNS.findIndex((column) => column.id === task.status);
  const due = task.due_at ? new Date(task.due_at) : null;
  const overdue =
    due && isBefore(due, new Date()) && task.status !== "concluida" && task.status !== "cancelada";
  return (
    <Card
      ref={setNodeRef}
      style={{
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : void 0,
      }}
      className={cn(
        "group border-border/70 p-4 shadow-sm transition-shadow hover:shadow-md",
        isDragging && "z-50 opacity-70 shadow-xl",
      )}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          aria-label="Arrastar tarefa"
          className="mt-0.5 cursor-grab text-muted-foreground/50 hover:text-foreground active:cursor-grabbing"
          {...listeners}
          {...attributes}
        >
          <GripVertical className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-semibold leading-snug text-foreground">{task.title}</h3>
            <Button
              variant="ghost"
              size="icon"
              className="-mr-2 -mt-2 h-8 w-8 opacity-70 hover:opacity-100"
              onClick={onEdit}
              aria-label={`Editar ${task.title}`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          </div>
          {task.description && (
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {task.description}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Badge
              variant="outline"
              className={cn("text-[10px]", PRIORITY[task.priority]?.className)}
            >
              {PRIORITY[task.priority]?.label ?? task.priority}
            </Badge>
            {due && (
              <Badge
                variant="outline"
                className={cn(
                  "gap-1 text-[10px]",
                  overdue && "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300",
                )}
              >
                <CalendarClock className="h-3 w-3" />
                {isToday(due)
                  ? `Hoje, ${format(due, "HH:mm")}`
                  : format(due, "dd MMM, HH:mm", {
                      locale: ptBR,
                    })}
              </Badge>
            )}
          </div>
          {(assignee || leadName) && (
            <div className="mt-3 space-y-1 border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
              {assignee && (
                <p className="flex items-center gap-1.5">
                  <UserRound className="h-3 w-3" />
                  {assignee}
                </p>
              )}
              {leadName && (
                <p className="truncate">
                  {"Cliente: "}
                  <span className="text-foreground/80">{leadName}</span>
                </p>
              )}
            </div>
          )}
          <div className="mt-3 flex justify-between">
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-[10px]"
              disabled={currentIndex <= 0}
              onClick={() => onMove(COLUMNS[currentIndex - 1]?.id)}
            >
              <ChevronLeft className="mr-1 h-3 w-3" />
              Voltar
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-[10px]"
              disabled={currentIndex >= COLUMNS.length - 1}
              onClick={() => onMove(COLUMNS[currentIndex + 1]?.id)}
            >
              Avançar
              <ChevronRight className="ml-1 h-3 w-3" />
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
function TaskColumn({ column, tasks, children }) {
  const { setNodeRef, isOver } = useDroppable({
    id: column.id,
  });
  const Icon = column.icon;
  return (
    <section
      ref={setNodeRef}
      className={cn(
        "flex min-h-[420px] w-[310px] shrink-0 flex-col rounded-xl border bg-muted/25 p-3 transition-colors xl:w-auto xl:min-w-0",
        isOver && "border-gold bg-gold/5",
      )}
    >
      <header className="mb-3 flex items-center justify-between px-1 py-1">
        <div className="flex items-center gap-2">
          <span className={cn("h-2 w-2 rounded-full", column.tone)} />
          <Icon className="h-4 w-4 text-muted-foreground" />
          <div>
            <h2 className="text-sm font-semibold">{column.title}</h2>
            <p className="text-[10px] text-muted-foreground">{column.description}</p>
          </div>
        </div>
        <Badge variant="secondary" className="min-w-7 justify-center">
          {tasks.length}
        </Badge>
      </header>
      <div className="space-y-3">
        {children}
        {tasks.length === 0 && (
          <div className="rounded-lg border border-dashed px-4 py-10 text-center text-xs text-muted-foreground">
            Solte uma tarefa aqui
          </div>
        )}
      </div>
    </section>
  );
}
function TasksBoard() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
  );
  const [dialogOpen, setDialogOpen] = reactExports.useState(false);
  const [clientPickerOpen, setClientPickerOpen] = reactExports.useState(false);
  const [draft, setDraft] = reactExports.useState(EMPTY_DRAFT);
  const [scope, setScope] = reactExports.useState("todas");
  const [filter, setFilter] = reactExports.useState("hoje");
  const [search, setSearch] = reactExports.useState("");
  const tasksQuery = useQuery({
    queryKey: ["internal-tasks"],
    queryFn: async ({ signal }) => {
      const rows = await readAllRows((after, limit) => {
        const query = supabase.from("tasks").select("*");
        return (after ? query.gt("id", after) : query).order("id").limit(limit).abortSignal(signal);
      });
      return rows.sort((a, b) => (a.due_at ?? "9999").localeCompare(b.due_at ?? "9999"));
    },
  });
  const peopleQuery = useQuery({
    queryKey: ["internal-task-people"],
    queryFn: async ({ signal }) => {
      const rows = await readAllRows((after, limit) => {
        const query = supabase
          .from("profiles")
          .select("id, full_name")
          .eq("approval_status", "approved");
        return (after ? query.gt("id", after) : query).order("id").limit(limit).abortSignal(signal);
      });
      return rows.sort((a, b) => (a.full_name ?? "").localeCompare(b.full_name ?? "", "pt-BR"));
    },
  });
  const leadsQuery = useQuery({
    queryKey: ["internal-task-leads"],
    queryFn: async ({ signal }) => {
      const rows = await readAllRows((after, limit) => {
        const query = supabase.from("leads").select("id,client_name,tax_id,client_type,created_at");
        return (after ? query.gt("id", after) : query).order("id").limit(limit).abortSignal(signal);
      });
      return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
  });
  const people = reactExports.useMemo(
    () => new Map((peopleQuery.data ?? []).map((person) => [person.id, person.full_name])),
    [peopleQuery.data],
  );
  const leads = reactExports.useMemo(
    () => new Map((leadsQuery.data ?? []).map((lead) => [lead.id, lead.client_name])),
    [leadsQuery.data],
  );
  const selectedLead = reactExports.useMemo(
    () => (leadsQuery.data ?? []).find((lead) => lead.id === draft.lead_id),
    [draft.lead_id, leadsQuery.data],
  );
  const scopedTasks = reactExports.useMemo(
    () =>
      (tasksQuery.data ?? []).filter((task) => scope === "todas" || task.assigned_to === user?.id),
    [scope, tasksQuery.data, user?.id],
  );
  const tasks = reactExports.useMemo(
    () =>
      scopedTasks.filter((task) => {
        const due = task.due_at ? new Date(task.due_at) : null;
        const open = task.status !== "concluida" && task.status !== "cancelada";
        const today = startOfDay(new Date());
        const matchesView =
          filter === "todas" ||
          (filter === "hoje" && due && isToday(due)) ||
          (filter === "atrasadas" && due && open && isBefore(due, today)) ||
          (filter === "proximas" && due && !isBefore(due, today) && !isToday(due));
        const haystack =
          `${task.title} ${task.description ?? ""} ${task.assigned_to ? (people.get(task.assigned_to) ?? "") : ""}`.toLocaleLowerCase(
            "pt-BR",
          );
        return matchesView && haystack.includes(search.trim().toLocaleLowerCase("pt-BR"));
      }),
    [scopedTasks, filter, search, people],
  );
  const saveMutation = useMutation({
    mutationFn: async (value) => {
      const payload = {
        title: value.title.trim(),
        description: value.description.trim() || null,
        priority: value.priority,
        status: value.status,
        due_at: value.due_at ? new Date(value.due_at).toISOString() : null,
        assigned_to: value.assigned_to === "unassigned" ? null : value.assigned_to,
        lead_id: value.lead_id === "none" ? null : value.lead_id,
        completed_at: value.status === "concluida" ? new Date().toISOString() : null,
      };
      if (value.id) {
        const { error } = await supabase.from("tasks").update(payload).eq("id", value.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("tasks").insert({
          ...payload,
          created_by: user?.id ?? null,
        });
        if (error) throw error;
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["internal-tasks"],
      });
      setDialogOpen(false);
      setDraft(EMPTY_DRAFT);
      toast.success(draft.id ? "Tarefa atualizada." : "Tarefa criada.");
    },
    onError: () => toast.error("Não foi possível salvar a tarefa."),
  });
  const moveMutation = useMutation({
    mutationFn: async ({ id, status }) => {
      const { error } = await supabase
        .from("tasks")
        .update({
          status,
          completed_at: status === "concluida" ? new Date().toISOString() : null,
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ["internal-tasks"],
      }),
    onError: () => toast.error("Não foi possível mover a tarefa."),
  });
  const deleteMutation = useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from("tasks").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["internal-tasks"],
      });
      setDialogOpen(false);
      toast.success("Tarefa excluída.");
    },
    onError: () => toast.error("Não foi possível excluir a tarefa."),
  });
  function openNew() {
    setDraft({
      ...EMPTY_DRAFT,
      assigned_to: user?.id ?? "unassigned",
      due_at: toLocalInput(new Date().toISOString()),
    });
    setDialogOpen(true);
  }
  function openEdit(task) {
    setDraft({
      id: task.id,
      title: task.title,
      description: task.description ?? "",
      priority: task.priority,
      status: task.status,
      due_at: toLocalInput(task.due_at),
      assigned_to: task.assigned_to ?? "unassigned",
      lead_id: task.lead_id ?? "none",
    });
    setDialogOpen(true);
  }
  function submit(event) {
    event.preventDefault();
    if (!draft.title.trim()) return;
    saveMutation.mutate(draft);
  }
  function onDragEnd(event) {
    const over = event.over?.id;
    if (over && COLUMNS.some((column) => column.id === over)) {
      const task = (tasksQuery.data ?? []).find((item) => item.id === event.active.id);
      if (task && task.status !== over)
        moveMutation.mutate({
          id: task.id,
          status: over,
        });
    }
  }
  const totalToday = scopedTasks.filter(
    (task) => task.due_at && isToday(new Date(task.due_at)),
  ).length;
  const overdueCount = scopedTasks.filter(
    (task) =>
      task.due_at &&
      isBefore(new Date(task.due_at), startOfDay(new Date())) &&
      !["concluida", "cancelada"].includes(task.status),
  ).length;
  const failedQuery = [tasksQuery, peopleQuery, leadsQuery].find((query) => query.isError);
  if (failedQuery) {
    return (
      <div className="p-4">
        <h1 className="text-3xl font-bold">Agenda e tarefas</h1>
        <QueryFeedback error={failedQuery.error} onRetry={() => void failedQuery.refetch()} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1800px] space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-gold-text">
            <ListTodo className="h-4 w-4" />
            Operação interna
          </div>
          <h1 className="text-3xl font-bold tracking-tight">Agenda e tarefas</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Organize o trabalho diário da equipe e acompanhe cada entrega.
          </p>
        </div>
        <Button onClick={openNew} className="bg-gold text-black hover:bg-gold/90">
          <Plus className="mr-2 h-4 w-4" />
          Nova tarefa
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Tarefas de hoje</p>
          <p className="mt-1 text-2xl font-bold">{totalToday}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Atrasadas</p>
          <p
            className={cn(
              "mt-1 text-2xl font-bold",
              overdueCount > 0 && "text-red-600 dark:text-red-300",
            )}
          >
            {overdueCount}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Total visível</p>
          <p className="mt-1 text-2xl font-bold">{tasks.length}</p>
        </Card>
      </div>
      <Card className="space-y-3 p-3">
        <div
          className="grid grid-cols-1 gap-2 rounded-xl bg-muted/40 p-1 sm:grid-cols-2"
          role="tablist"
          aria-label="Visualização das tarefas"
        >
          <Button
            role="tab"
            aria-selected={scope === "todas"}
            variant={scope === "todas" ? "default" : "ghost"}
            onClick={() => setScope("todas")}
            className={cn(
              "justify-center gap-2",
              scope === "todas" && "bg-foreground text-background",
            )}
          >
            <UsersRound className="h-4 w-4" />
            Todas as tarefas
            <Badge variant="secondary" className="ml-1">
              {(tasksQuery.data ?? []).length}
            </Badge>
          </Button>
          <Button
            role="tab"
            aria-selected={scope === "minhas"}
            variant={scope === "minhas" ? "default" : "ghost"}
            onClick={() => setScope("minhas")}
            className={cn(
              "justify-center gap-2",
              scope === "minhas" && "bg-foreground text-background",
            )}
          >
            <UserRound className="h-4 w-4" />
            Minhas tarefas
            <Badge variant="secondary" className="ml-1">
              {(tasksQuery.data ?? []).filter((task) => task.assigned_to === user?.id).length}
            </Badge>
          </Button>
        </div>
        <div className="flex flex-col gap-3 border-t border-border/60 pt-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {["hoje", "atrasadas", "proximas", "todas"].map((item) => (
              <Button
                variant={filter === item ? "default" : "ghost"}
                size="sm"
                onClick={() => setFilter(item)}
                className={cn(filter === item && "bg-foreground text-background")}
                key={item}
              >
                {item === "hoje"
                  ? "Hoje"
                  : item === "atrasadas"
                    ? "Atrasadas"
                    : item === "proximas"
                      ? "Próximas"
                      : "Todas"}
              </Button>
            ))}
          </div>
          <div className="relative w-full lg:w-80">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar tarefa ou responsável"
              className="pl-9"
            />
          </div>
        </div>
      </Card>
      {tasksQuery.isError ? (
        <Card className="border-destructive/30 p-6 text-sm text-destructive">
          Não foi possível carregar as tarefas. Verifique a conexão com o banco.
        </Card>
      ) : (
        <DndContext sensors={sensors} onDragEnd={onDragEnd}>
          <div className="grid gap-4 overflow-x-auto pb-3 xl:grid-cols-4">
            {COLUMNS.map((column) => {
              const columnTasks = tasks.filter((task) => task.status === column.id);
              return (
                <TaskColumn column={column} tasks={columnTasks} key={column.id}>
                  {columnTasks.map((task) => (
                    <TaskCard
                      task={task}
                      assignee={
                        task.assigned_to
                          ? (people.get(task.assigned_to) ?? "Usuário da equipe")
                          : void 0
                      }
                      leadName={task.lead_id ? leads.get(task.lead_id) : void 0}
                      onEdit={() => openEdit(task)}
                      onMove={(status) =>
                        moveMutation.mutate({
                          id: task.id,
                          status,
                        })
                      }
                      key={task.id}
                    />
                  ))}
                </TaskColumn>
              );
            })}
          </div>
        </DndContext>
      )}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-xl">
          <form onSubmit={submit}>
            <DialogHeader>
              <DialogTitle>{draft.id ? "Editar tarefa" : "Nova tarefa"}</DialogTitle>
              <DialogDescription>
                Defina o responsável, prazo e prioridade desta atividade interna.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-5">
              <div className="space-y-1.5">
                <Label htmlFor="task-title">Título</Label>
                <Input
                  id="task-title"
                  value={draft.title}
                  onChange={(event) =>
                    setDraft((value) => ({
                      ...value,
                      title: event.target.value,
                    }))
                  }
                  required
                  autoFocus
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="task-description">Descrição</Label>
                <Textarea
                  id="task-description"
                  value={draft.description}
                  onChange={(event) =>
                    setDraft((value) => ({
                      ...value,
                      description: event.target.value,
                    }))
                  }
                  rows={3}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Prioridade</Label>
                  <Select
                    value={draft.priority}
                    onValueChange={(value) =>
                      setDraft((draftValue) => ({
                        ...draftValue,
                        priority: value,
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="baixa">Baixa</SelectItem>
                      <SelectItem value="media">Média</SelectItem>
                      <SelectItem value="alta">Alta</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Status</Label>
                  <Select
                    value={draft.status}
                    onValueChange={(value) =>
                      setDraft((draftValue) => ({
                        ...draftValue,
                        status: value,
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {COLUMNS.map((column) => (
                        <SelectItem value={column.id} key={column.id}>
                          {column.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="task-due">Prazo</Label>
                  <Input
                    id="task-due"
                    type="datetime-local"
                    value={draft.due_at}
                    onChange={(event) =>
                      setDraft((value) => ({
                        ...value,
                        due_at: event.target.value,
                      }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="task-assignee">Responsável</Label>
                  <Select
                    value={draft.assigned_to}
                    onValueChange={(value) =>
                      setDraft((draftValue) => ({
                        ...draftValue,
                        assigned_to: value,
                      }))
                    }
                  >
                    <SelectTrigger id="task-assignee">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="unassigned">Sem responsável</SelectItem>
                      {(peopleQuery.data ?? []).map((person) => (
                        <SelectItem value={person.id} key={person.id}>
                          {person.full_name || "Usuário interno"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="task-client">Cliente relacionado</Label>
                <Popover open={clientPickerOpen} onOpenChange={setClientPickerOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      id="task-client"
                      role="combobox"
                      aria-expanded={clientPickerOpen}
                      className="h-auto min-h-10 w-full justify-between px-3 py-2 text-left font-normal"
                    >
                      {selectedLead ? (
                        <span className="min-w-0">
                          <span className="block truncate font-medium">
                            {compactClientName(selectedLead.client_name)}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {selectedLead.tax_id
                              ? `${selectedLead.client_type === "PJ" ? "CNPJ" : "CPF"}: ${formatTaxId(selectedLead.tax_id)}`
                              : "CPF não informado"}
                          </span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Nenhum cliente relacionado</span>
                      )}
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-[var(--radix-popover-trigger-width)] p-0"
                    align="start"
                  >
                    <Command>
                      <CommandInput placeholder="Buscar por nome ou CPF..." />
                      <CommandList>
                        <CommandEmpty>Nenhum cliente encontrado.</CommandEmpty>
                        <CommandGroup>
                          <CommandItem
                            value="nenhum cliente sem relacionamento"
                            onSelect={() => {
                              setDraft((draftValue) => ({
                                ...draftValue,
                                lead_id: "none",
                              }));
                              setClientPickerOpen(false);
                            }}
                          >
                            <span className="text-muted-foreground">Nenhum cliente</span>
                          </CommandItem>
                          {(leadsQuery.data ?? []).map((lead) => {
                            const document = lead.tax_id ? formatTaxId(lead.tax_id) : "";
                            return (
                              <CommandItem
                                value={`${lead.client_name ?? ""} ${compactClientName(lead.client_name)} ${lead.tax_id ?? ""} ${document}`}
                                onSelect={() => {
                                  setDraft((draftValue) => ({
                                    ...draftValue,
                                    lead_id: lead.id,
                                  }));
                                  setClientPickerOpen(false);
                                }}
                                className="items-start py-2.5"
                                key={lead.id}
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-medium">
                                    {compactClientName(lead.client_name)}
                                  </p>
                                  <p className="text-xs text-muted-foreground">
                                    {lead.tax_id
                                      ? `${lead.client_type === "PJ" ? "CNPJ" : "CPF"}: ${document}`
                                      : "CPF não informado"}
                                  </p>
                                </div>
                                {draft.lead_id === lead.id && (
                                  <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold-text" />
                                )}
                              </CommandItem>
                            );
                          })}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>
            </div>
            <DialogFooter className="gap-2 sm:justify-between">
              {draft.id ? (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => deleteMutation.mutate(draft.id)}
                  disabled={deleteMutation.isPending}
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Excluir
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={saveMutation.isPending}
                  className="bg-gold text-black hover:bg-gold/90"
                >
                  {saveMutation.isPending ? "Salvando..." : "Salvar tarefa"}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
export { TasksBoard };
