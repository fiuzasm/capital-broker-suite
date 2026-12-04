import { readAllRows } from "@/lib/read-all-rows";
import { QueryFeedback } from "@/components/QueryFeedback";
import * as reactExports from "react";
import { Navigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import { useSensors } from "@dnd-kit/core";
import { useSensor } from "@dnd-kit/core";
import { DndContext } from "@dnd-kit/core";
import { closestCenter } from "@dnd-kit/core";
import { DragOverlay } from "@dnd-kit/core";
import { PointerSensor } from "@dnd-kit/core";
import { useDraggable } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import { horizontalListSortingStrategy } from "@dnd-kit/sortable";
import { useSortable } from "@dnd-kit/sortable";
import { arrayMove } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PageContainer } from "@/components/PageHeader";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { DialogContent } from "@/components/ui/dialog";
import { DialogHeader } from "@/components/ui/dialog";
import { DialogTitle } from "@/components/ui/dialog";
import { DialogFooter } from "@/components/ui/dialog";
import { DialogDescription } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { SelectTrigger } from "@/components/ui/select";
import { SelectValue } from "@/components/ui/select";
import { SelectContent } from "@/components/ui/select";
import { SelectItem } from "@/components/ui/select";
import { Table } from "@/components/ui/table";
import { TableHeader } from "@/components/ui/table";
import { TableRow } from "@/components/ui/table";
import { TableHead } from "@/components/ui/table";
import { TableBody } from "@/components/ui/table";
import { TableCell } from "@/components/ui/table";
import { toast } from "sonner";
import { FileUp } from "lucide-react";
import { MoveHorizontal } from "lucide-react";
import { Plus } from "lucide-react";
import { Search } from "lucide-react";
import { Eye } from "lucide-react";
import { Copy } from "lucide-react";
import { MessageCircle } from "lucide-react";
import { CircleX } from "lucide-react";
import { Pencil } from "lucide-react";
import { Trash2 } from "lucide-react";
import { GripVertical } from "lucide-react";
import { Mail } from "lucide-react";
import { Phone } from "lucide-react";
import { MapPin } from "lucide-react";
import { CalendarClock } from "lucide-react";
import { UserCheck } from "lucide-react";
const DEFAULT_STAGES = [
  {
    key: "novo",
    label: "Novo",
    description: "Cadastro recebido pelo formulário ou criado manualmente",
    sort_order: 10,
  },
  {
    key: "entrar_em_contato",
    label: "Entrar em contato",
    description: "Ligar, mandar WhatsApp ou iniciar conversa",
    sort_order: 20,
  },
  {
    key: "contato_realizado",
    label: "Contato realizado",
    description: "Primeira conversa feita com o potencial parceiro",
    sort_order: 30,
  },
  {
    key: "reuniao_agendada",
    label: "Reunião agendada",
    description: "Reunião marcada para qualificação e apresentação",
    sort_order: 40,
  },
  {
    key: "em_negociacao",
    label: "Em negociação",
    description: "Parceiro avaliando condições e próximos passos",
    sort_order: 50,
  },
  {
    key: "virou_parceiro",
    label: "Virou parceiro",
    description: "Corretor aprovado para entrar na operação",
    sort_order: 60,
  },
  {
    key: "sem_interesse",
    label: "Sem interesse",
    description: "Sem aderência ou sem interesse no momento",
    sort_order: 70,
  },
];
const LEGACY_STAGE_LABELS = {
  contato: "Entrar em contato",
  reuniao: "Fazer reunião",
  proposta: "Enviar proposta",
  retorno: "Aguardando retorno",
  convertido: "Virou corretor",
  descartado: "Descartado",
};
const PRIORITY_LABELS = {
  baixa: "Baixa",
  media: "Média",
  alta: "Alta",
};
const EMPTY_PROSPECT = {
  full_name: "",
  email: "",
  phone: "",
  city: "",
  source: "",
  notes: "",
  stage: "novo",
  priority: "media",
  next_action_at: "",
};
function BrokerProspectsPage() {
  const { role, user } = useAuth();
  const canManage = role === "admin" || role === "gerente";
  const isAdmin = role === "admin";
  const qc = useQueryClient();
  const importRef = reactExports.useRef(null);
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
  );
  const [activeId, setActiveId] = reactExports.useState(null);
  const [dialogOpen, setDialogOpen] = reactExports.useState(false);
  const [editing, setEditing] = reactExports.useState({
    ...EMPTY_PROSPECT,
  });
  const [stageDialogOpen, setStageDialogOpen] = reactExports.useState(false);
  const [stageEditing, setStageEditing] = reactExports.useState({
    label: "",
    description: "",
  });
  const [searchTerm, setSearchTerm] = reactExports.useState("");
  const [statusFilter, setStatusFilter] = reactExports.useState("todos");
  const [areaFilter, setAreaFilter] = reactExports.useState("todos");
  const [creditClientFilter, setCreditClientFilter] = reactExports.useState("todos");
  const [interestFilter, setInterestFilter] = reactExports.useState("todos");
  const [detailsProspect, setDetailsProspect] = reactExports.useState(null);
  const [viewMode, setViewMode] = reactExports.useState("kanban");
  reactExports.useEffect(() => {
    if (window.matchMedia("(max-width: 767px)").matches) setViewMode("list");
  }, []);
  const {
    data: prospects = [],
    isLoading,
    error: prospectsError,
    refetch: reloadProspects,
  } = useQuery({
    queryKey: ["broker-prospects"],
    enabled: canManage,
    staleTime: 3e4,
    refetchInterval: 15e3,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const rows = await readAllRows((after, limit) => {
        const query = supabase.from("broker_prospects").select("*");
        return (after ? query.gt("id", after) : query).order("id").limit(limit).abortSignal(signal);
      });
      return rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    },
  });
  const { data: stageRows = DEFAULT_STAGES } = useQuery({
    queryKey: ["broker-prospect-stages"],
    enabled: canManage,
    staleTime: 3e4,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("broker_prospect_stages")
        .select("key,label,description,sort_order")
        .order("sort_order", {
          ascending: true,
        });
      if (error) {
        console.warn("broker_prospect_stages unavailable, using defaults", error.message);
        return DEFAULT_STAGES;
      }
      return data?.length ? data : DEFAULT_STAGES;
    },
  });
  const stages = reactExports.useMemo(
    () => mergeStageDefinitions(stageRows, prospects),
    [stageRows, prospects],
  );
  const filteredProspects = reactExports.useMemo(
    () =>
      prospects.filter((prospect) => {
        const search = normalizeSearch(searchTerm);
        const area = getProspectArea(prospect);
        const creditClient = prospect.has_potential_client ?? "";
        const interest = prospect.principal_interesse ?? "";
        const searchableText = getProspectSearchText(prospect);
        const matchesSearch = !search || normalizeSearch(searchableText).includes(search);
        return (
          matchesSearch &&
          (statusFilter === "todos" || prospect.stage === statusFilter) &&
          (areaFilter === "todos" || area === areaFilter) &&
          (creditClientFilter === "todos" || creditClient === creditClientFilter) &&
          (interestFilter === "todos" || interest === interestFilter)
        );
      }),
    [areaFilter, creditClientFilter, interestFilter, prospects, searchTerm, statusFilter],
  );
  const areaOptions = reactExports.useMemo(
    () => uniqueOptions(prospects.map(getProspectArea)),
    [prospects],
  );
  const creditClientOptions = reactExports.useMemo(
    () => uniqueOptions(prospects.map((prospect) => prospect.has_potential_client)),
    [prospects],
  );
  const interestOptions = reactExports.useMemo(
    () => uniqueOptions(prospects.map((prospect) => prospect.principal_interesse)),
    [prospects],
  );
  reactExports.useEffect(() => {
    if (!canManage) return;
    const channel = supabase
      .channel("broker-prospects-realtime")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "broker_prospects",
        },
        (payload) => {
          const incoming = payload.new;
          const removed = payload.old;
          qc.setQueryData(["broker-prospects"], (old = []) => {
            if (payload.eventType === "DELETE" && removed?.id) {
              return old.filter((prospect) => prospect.id !== removed.id);
            }
            if (!incoming?.id) return old;
            const exists = old.some((prospect) => prospect.id === incoming.id);
            const next = exists
              ? old.map((prospect) =>
                  prospect.id === incoming.id
                    ? {
                        ...prospect,
                        ...incoming,
                      }
                    : prospect,
                )
              : [incoming, ...old];
            return next.sort((a, b) =>
              String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? "")),
            );
          });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "broker_prospect_stages",
        },
        () => {
          qc.invalidateQueries({
            queryKey: ["broker-prospect-stages"],
          });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [canManage, qc]);
  const activeProspect = prospects.find((p) => p.id === activeId);
  const counts = reactExports.useMemo(
    () =>
      stages.reduce((acc, stage) => {
        acc[stage.key] = prospects.filter((p) => p.stage === stage.key).length;
        return acc;
      }, {}),
    [prospects, stages],
  );
  if (!canManage) return <Navigate to="/dashboard" replace />;
  if (prospectsError) {
    return (
      <PageContainer>
        <PageHeader title="Prospecção de corretores" />
        <QueryFeedback error={prospectsError} onRetry={() => void reloadProspects()} />
      </PageContainer>
    );
  }
  async function reorderStages(activeKey, overKey) {
    if (activeKey === overKey) return;
    const oldIndex = stages.findIndex((stage) => stage.key === activeKey);
    const newIndex = stages.findIndex((stage) => stage.key === overKey);
    if (oldIndex < 0 || newIndex < 0) return;
    const reordered = arrayMove(stages, oldIndex, newIndex).map((stage, index) => ({
      ...stage,
      sort_order: (index + 1) * 10,
    }));
    qc.setQueryData(["broker-prospect-stages"], reordered);
    const { error } = await supabase.from("broker_prospect_stages").upsert(
      reordered.map((stage) => ({
        key: stage.key,
        label: stage.label,
        description: stage.description,
        sort_order: stage.sort_order,
      })),
      {
        onConflict: "key",
      },
    );
    if (error) {
      toast.error("Não foi possível mover a aba", {
        description: error.message,
      });
      qc.invalidateQueries({
        queryKey: ["broker-prospect-stages"],
      });
      return;
    }
    toast.success("Ordem das abas atualizada");
  }
  async function onDragEnd(event) {
    setActiveId(null);
    const { active, over } = event;
    if (!over) return;
    const activeType = active.data.current?.type;
    if (activeType === "stage") {
      if (over.data.current?.type !== "stage") return;
      await reorderStages(
        String(active.data.current?.key ?? ""),
        String(over.data.current?.key ?? ""),
      );
      return;
    }
    const overType = over.data.current?.type;
    const newStage =
      overType === "stage"
        ? String(over.data.current?.key ?? "")
        : overType === "prospect"
          ? String(over.data.current?.stage ?? "")
          : "";
    if (!newStage) return;
    const prospect = prospects.find((p) => p.id === active.id);
    if (!prospect || prospect.stage === newStage) return;
    const now = new Date().toISOString();
    qc.setQueryData(["broker-prospects"], (old) =>
      (old ?? []).map((p) =>
        p.id === prospect.id
          ? {
              ...p,
              stage: newStage,
              updated_at: now,
              last_contact_at:
                newStage === "entrar_em_contato" ||
                newStage === "contato_realizado" ||
                newStage === "reuniao_agendada"
                  ? now
                  : p.last_contact_at,
            }
          : p,
      ),
    );
    const { error } = await supabase
      .from("broker_prospects")
      .update({
        stage: newStage,
        updated_at: now,
        last_contact_at:
          newStage === "entrar_em_contato" ||
          newStage === "contato_realizado" ||
          newStage === "reuniao_agendada"
            ? now
            : void 0,
      })
      .eq("id", prospect.id);
    if (error) {
      toast.error("Não foi possível mover o corretor", {
        description: error.message,
      });
      qc.invalidateQueries({
        queryKey: ["broker-prospects"],
      });
      return;
    }
    toast.success(`${prospect.full_name} movido para ${stageLabel(newStage, stages)}`);
  }
  function openNew(stage = "novo") {
    setEditing({
      ...EMPTY_PROSPECT,
      stage,
    });
    setDialogOpen(true);
  }
  function openNewStage() {
    setStageEditing({
      key: void 0,
      label: "",
      description: "",
    });
    setStageDialogOpen(true);
  }
  function openEditStage(stage) {
    setStageEditing({
      key: stage.key,
      label: stage.label,
      description: stage.description ?? "",
    });
    setStageDialogOpen(true);
  }
  async function saveStage() {
    const label = stageEditing.label.trim();
    if (!label) {
      toast.error("Informe o nome da nova aba");
      return;
    }
    const isEditing = Boolean(stageEditing.key);
    const key = stageEditing.key ?? makeUniqueStageKey(label, stages);
    const sortOrder = Math.max(0, ...stages.map((stage) => stage.sort_order)) + 10;
    const payload = {
      key,
      label,
      description: cleanOptional(stageEditing.description),
      sort_order: isEditing
        ? (stages.find((stage) => stage.key === key)?.sort_order ?? sortOrder)
        : sortOrder,
      created_by: user?.id ?? null,
    };
    const updatePayload = {
      label: payload.label,
      description: payload.description,
      sort_order: payload.sort_order,
    };
    const query = supabase.from("broker_prospect_stages");
    const { error } = isEditing
      ? await query.update(updatePayload).eq("key", key)
      : await query.insert(payload);
    if (error) {
      toast.error(isEditing ? "Não foi possível renomear a aba" : "Não foi possível criar a aba", {
        description: error.message,
      });
      return;
    }
    toast.success(isEditing ? `Aba renomeada para "${label}"` : `Aba "${label}" criada`);
    setStageDialogOpen(false);
    qc.invalidateQueries({
      queryKey: ["broker-prospect-stages"],
    });
  }
  async function deleteStage(stage) {
    if (!isAdmin) return;
    const prospectsInStage = prospects.filter((prospect) => prospect.stage === stage.key).length;
    if (prospectsInStage > 0) {
      toast.error("Não é possível excluir uma aba com prospects", {
        description: "Mova os cards para outra etapa antes de apagar esta aba.",
      });
      return;
    }
    if (!confirm(`Excluir a aba "${stage.label}" da Captação de Parceiros?`)) return;
    const { error } = await supabase.from("broker_prospect_stages").delete().eq("key", stage.key);
    if (error) {
      toast.error("Não foi possível excluir a aba", {
        description: error.message,
      });
      return;
    }
    toast.success(`Aba "${stage.label}" excluída`);
    qc.invalidateQueries({
      queryKey: ["broker-prospect-stages"],
    });
  }
  function openEdit(prospect) {
    setEditing({
      id: prospect.id,
      full_name: prospect.full_name,
      email: prospect.email ?? "",
      phone: prospect.phone ?? "",
      city: prospect.city ?? "",
      source: prospect.source ?? "",
      notes: prospect.notes ?? "",
      stage: prospect.stage,
      priority: prospect.priority,
      next_action_at: toDateTimeLocal(prospect.next_action_at),
    });
    setDialogOpen(true);
  }
  async function saveProspect() {
    const payload = normalizeForm(editing, user?.id);
    if (!payload.full_name) {
      toast.error("Informe o nome do possível corretor");
      return;
    }
    if (editing.id) {
      const { error } = await supabase
        .from("broker_prospects")
        .update(payload)
        .eq("id", editing.id);
      if (error)
        return toast.error("Erro ao atualizar", {
          description: error.message,
        });
      toast.success("Prospect atualizado");
    } else {
      const { error } = await supabase.from("broker_prospects").insert(payload);
      if (error)
        return toast.error("Erro ao criar", {
          description: error.message,
        });
      toast.success("Prospect criado no kanban");
    }
    setDialogOpen(false);
    qc.invalidateQueries({
      queryKey: ["broker-prospects"],
    });
  }
  async function updateProspectStage(prospect, stage) {
    const now = new Date().toISOString();
    const { error } = await supabase
      .from("broker_prospects")
      .update({
        stage,
        updated_at: now,
        last_contact_at:
          stage === "entrar_em_contato" ||
          stage === "contato_realizado" ||
          stage === "reuniao_agendada"
            ? now
            : prospect.last_contact_at,
      })
      .eq("id", prospect.id);
    if (error) {
      toast.error("Não foi possível alterar o status", {
        description: error.message,
      });
      return;
    }
    toast.success(`Status alterado para ${stageLabel(stage, stages)}`);
    qc.invalidateQueries({
      queryKey: ["broker-prospects"],
    });
    setDetailsProspect((current) =>
      current?.id === prospect.id
        ? {
            ...current,
            stage,
          }
        : current,
    );
  }
  async function deleteProspect(prospect) {
    if (!confirm(`Remover "${prospect.full_name}" da prospecção?`)) return;
    const { error } = await supabase.from("broker_prospects").delete().eq("id", prospect.id);
    if (error)
      return toast.error("Erro ao remover", {
        description: error.message,
      });
    toast.success("Prospect removido");
    qc.invalidateQueries({
      queryKey: ["broker-prospects"],
    });
  }
  async function copyProspectPhone(prospect) {
    if (!prospect.phone) {
      toast.error("Este prospect não possui telefone");
      return;
    }
    try {
      await navigator.clipboard.writeText(prospect.phone);
      toast.success("Número copiado", {
        description: prospect.phone,
      });
    } catch {
      toast.error("Não foi possível copiar o número");
    }
  }
  async function discardProspect(prospect) {
    const discardStage = getDiscardStage(stages);
    if (!discardStage) {
      toast.error("Não encontrei a aba Descartado", {
        description: "Crie uma aba chamada Descartado antes de usar esta ação.",
      });
      return;
    }
    await updateProspectStage(prospect, discardStage.key);
  }
  async function convertToBroker(prospect) {
    if (!prospect.email) {
      toast.error("Informe o e-mail antes de converter em corretor");
      openEdit(prospect);
      return;
    }
    const { error: brokerError } = await supabase.from("brokers").insert({
      full_name: prospect.full_name,
      email: prospect.email,
      phone: prospect.phone,
      city: prospect.city,
      commission_percent: 1.5,
      status: "ativo",
    });
    if (brokerError) {
      toast.error("Erro ao criar corretor", {
        description: brokerError.message,
      });
      return;
    }
    const { error: prospectError } = await supabase
      .from("broker_prospects")
      .update({
        stage: "virou_parceiro",
      })
      .eq("id", prospect.id);
    if (prospectError) {
      toast.warning("Corretor criado, mas não consegui mover o card", {
        description: prospectError.message,
      });
    } else {
      toast.success("Corretor criado e movido para Virou parceiro");
    }
    qc.invalidateQueries({
      queryKey: ["broker-prospects"],
    });
    qc.invalidateQueries({
      queryKey: ["brokers-page"],
    });
  }
  async function importProspectsFile(file) {
    try {
      const rows = await parseProspectsFile(file);
      const payload = rows
        .map((row) => importRowToProspect(row, user?.id))
        .filter((row) => row.full_name);
      const existingProspects = await readAllRows((after, limit) => {
        const query = supabase.from("broker_prospects").select("id, full_name, phone");
        return (after ? query.gt("id", after) : query).order("id").limit(limit);
      });
      const deduped = filterDuplicateProspects(payload, existingProspects);
      if (!deduped.items.length) {
        toast.error("Não encontrei nomes na planilha", {
          description: deduped.skipped
            ? `${deduped.skipped} registro(s) duplicado(s) foram ignorados.`
            : "Use uma coluna como Cliente, Nome ou Nome completo.",
        });
        return;
      }
      const { error } = await supabase.from("broker_prospects").insert(deduped.items);
      if (error) throw error;
      toast.success(`${deduped.items.length} prospect(s) importado(s)`, {
        description: deduped.skipped
          ? `${deduped.skipped} duplicado(s) ignorado(s) por nome/telefone.`
          : void 0,
      });
      qc.invalidateQueries({
        queryKey: ["broker-prospects"],
      });
    } catch (error) {
      toast.error("Erro ao importar planilha", {
        description: error instanceof Error ? error.message : "Revise o arquivo e tente de novo.",
      });
    } finally {
      if (importRef.current) importRef.current.value = "";
    }
  }
  const editingProspect = editing.id
    ? prospects.find((prospect) => prospect.id === editing.id)
    : null;
  return (
    <PageContainer className="max-w-none">
      <PageHeader
        eyebrow="Admin"
        title="Captação de Parceiros"
        description="Acompanhe os cadastros recebidos pelo formulário público e organize cada parceiro por status."
        actions={
          <>
            <input
              ref={importRef}
              type="file"
              accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) importProspectsFile(file);
              }}
            />
            <Button variant="outline" onClick={() => importRef.current?.click()}>
              <FileUp className="h-4 w-4 mr-2" />
              Importar Excel/CSV
            </Button>
            <Button variant="outline" onClick={openNewStage}>
              <MoveHorizontal className="h-4 w-4 mr-2" />
              Nova aba
            </Button>
            <Button
              variant="outline"
              onClick={() => setViewMode((mode) => (mode === "kanban" ? "list" : "kanban"))}
            >
              <MoveHorizontal className="h-4 w-4 mr-2" />
              {viewMode === "kanban" ? "Ver como lista" : "Ver Kanban"}
            </Button>
            <Button className="gradient-primary text-primary-foreground" onClick={() => openNew()}>
              <Plus className="h-4 w-4 mr-2" />
              Novo prospect
            </Button>
          </>
        }
      />
      <div className="mb-6 grid grid-cols-1 gap-3 min-[430px]:grid-cols-2 md:grid-cols-4 xl:grid-cols-7">
        {stages.map((stage) => (
          <Card className="p-3 border-border/60 bg-card/70" key={stage.key}>
            <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
              {stage.label}
            </div>
            <div className="text-2xl font-semibold text-foreground mt-1">
              {counts[stage.key] ?? 0}
            </div>
          </Card>
        ))}
      </div>
      {viewMode === "list" ? (
        <Card className="mb-6 overflow-hidden border-border/70">
          <div className="border-b bg-card/80 p-4">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-foreground">Leads de Parceiros</h2>
                <p className="text-sm text-muted-foreground">
                  {filteredProspects.length}
                  {" de "}
                  {prospects.length}
                  {" cadastro(s) encontrados."}
                </p>
              </div>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[240px_180px_190px_190px_220px]">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    placeholder="Buscar nome, WhatsApp ou dados"
                    className="pl-9"
                  />
                </div>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger>
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos os status</SelectItem>
                    {stages.map((stage) => (
                      <SelectItem value={stage.key} key={stage.key}>
                        {stage.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={areaFilter} onValueChange={setAreaFilter}>
                  <SelectTrigger>
                    <SelectValue placeholder="Área" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todas as áreas</SelectItem>
                    {areaOptions.map((option) => (
                      <SelectItem value={option} key={option}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={creditClientFilter} onValueChange={setCreditClientFilter}>
                  <SelectTrigger>
                    <SelectValue placeholder="Cliente crédito" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos</SelectItem>
                    {creditClientOptions.map((option) => (
                      <SelectItem value={option} key={option}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={interestFilter} onValueChange={setInterestFilter}>
                  <SelectTrigger>
                    <SelectValue placeholder="Interesse" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos os interesses</SelectItem>
                    {interestOptions.map((option) => (
                      <SelectItem value={option} key={option}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Área de atuação</TableHead>
                  <TableHead>Carteira</TableHead>
                  <TableHead>Cliente crédito</TableHead>
                  <TableHead>Interesse</TableHead>
                  <TableHead>WhatsApp</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Cadastro</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={9} className="py-10 text-center text-muted-foreground">
                      Carregando cadastros...
                    </TableCell>
                  </TableRow>
                ) : filteredProspects.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="py-10 text-center text-muted-foreground">
                      Nenhum lead encontrado com os filtros atuais.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredProspects.map((prospect) => (
                    <TableRow className="cursor-pointer" key={prospect.id}>
                      <TableCell
                        className="font-medium"
                        onClick={() => setDetailsProspect(prospect)}
                      >
                        {prospect.full_name}
                      </TableCell>
                      <TableCell>{getProspectArea(prospect) || "—"}</TableCell>
                      <TableCell>{prospect.property_clients || "—"}</TableCell>
                      <TableCell>{prospect.has_potential_client || "—"}</TableCell>
                      <TableCell className="max-w-[220px] truncate">
                        {prospect.principal_interesse || "—"}
                      </TableCell>
                      <TableCell>
                        {prospect.phone ? (
                          <a
                            href={createProspectWhatsAppUrl(prospect)}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-primary hover:underline"
                          >
                            {prospect.phone}
                          </a>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        <Select
                          value={prospect.stage}
                          onValueChange={(stage) => updateProspectStage(prospect, stage)}
                        >
                          <SelectTrigger className="h-9 w-[170px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {stages.map((stage) => (
                              <SelectItem value={stage.key} key={stage.key}>
                                {stage.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatDate(prospect.submitted_at ?? prospect.created_at)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            className="h-8 w-8"
                            title="Ver detalhes"
                            onClick={() => setDetailsProspect(prospect)}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          {prospect.phone && (
                            <Button
                              type="button"
                              size="icon"
                              variant="outline"
                              className="h-8 w-8 text-gold hover:text-gold"
                              title="Copiar número"
                              onClick={() => copyProspectPhone(prospect)}
                            >
                              <Copy className="h-4 w-4" />
                            </Button>
                          )}
                          {prospect.phone && (
                            <Button
                              type="button"
                              size="icon"
                              variant="outline"
                              className="h-8 w-8 text-success hover:text-success"
                              title="Chamar no WhatsApp"
                              asChild
                            >
                              <a
                                href={createProspectWhatsAppUrl(prospect)}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <MessageCircle className="h-4 w-4" />
                              </a>
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            title="Enviar para descartado"
                            onClick={() => discardProspect(prospect)}
                          >
                            <CircleX className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
      ) : (
        <>
          <Card className="mb-4 border-border/70 bg-card/75 p-3">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Buscar na captação</h2>
                <p className="text-xs text-muted-foreground">
                  Busque por nome, telefone, cidade ou respostas do Forms.
                </p>
              </div>
              <div className="relative w-full md:max-w-md">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="Buscar nome, telefone ou dados..."
                  className="pl-9"
                />
              </div>
            </div>
            {searchTerm.trim() && (
              <p className="mt-2 text-xs text-muted-foreground">
                {filteredProspects.length}
                {" de "}
                {prospects.length}
                {" cadastro(s) encontrados."}
              </p>
            )}
          </Card>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={(event) => {
              if (event.active.data.current?.type === "prospect") {
                setActiveId(String(event.active.id));
              }
            }}
            onDragEnd={onDragEnd}
          >
            <SortableContext
              items={stages.map((stage) => stageSortableId(stage.key))}
              strategy={horizontalListSortingStrategy}
            >
              <div className="flex gap-4 overflow-x-auto pb-4 -mx-2 px-2">
                {stages.map((stage) => {
                  const columnProspects = filteredProspects.filter((p) => p.stage === stage.key);
                  return (
                    <ProspectColumn
                      stage={stage}
                      count={columnProspects.length}
                      onAdd={() => openNew(stage.key)}
                      onEdit={() => openEditStage(stage)}
                      canDelete={isAdmin}
                      onDelete={() => deleteStage(stage)}
                      key={stage.key}
                    >
                      {isLoading && (
                        <div className="text-sm text-muted-foreground p-3">Carregando...</div>
                      )}
                      {!isLoading && columnProspects.length === 0 && (
                        <div className="rounded-md border border-dashed border-border p-4 text-xs text-muted-foreground leading-relaxed">
                          {searchTerm.trim()
                            ? "Nenhum prospect encontrado nesta etapa."
                            : "Nenhum prospect nesta etapa."}
                        </div>
                      )}
                      {columnProspects.map((prospect) => (
                        <ProspectCard
                          prospect={prospect}
                          onEdit={() => openEdit(prospect)}
                          onDelete={() => deleteProspect(prospect)}
                          onConvert={() => convertToBroker(prospect)}
                          onCopyPhone={() => copyProspectPhone(prospect)}
                          onDiscard={() => discardProspect(prospect)}
                          key={prospect.id}
                        />
                      ))}
                    </ProspectColumn>
                  );
                })}
              </div>
            </SortableContext>
            <DragOverlay>
              {activeProspect && (
                <ProspectCard
                  prospect={activeProspect}
                  dragging
                  onEdit={() => void 0}
                  onDelete={() => void 0}
                  onConvert={() => void 0}
                  onCopyPhone={() => void 0}
                  onDiscard={() => void 0}
                />
              )}
            </DragOverlay>
          </DndContext>
        </>
      )}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editing.id ? "Editar possível corretor" : "Novo possível corretor"}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <Label htmlFor="prospect-name">Nome completo *</Label>
                <Input
                  id="prospect-name"
                  value={editing.full_name}
                  onChange={(event) =>
                    setEditing({
                      ...editing,
                      full_name: event.target.value,
                    })
                  }
                  placeholder="Ex.: Mariana Almeida"
                />
              </div>
              <div>
                <Label htmlFor="prospect-email">E-mail</Label>
                <Input
                  id="prospect-email"
                  type="email"
                  value={editing.email}
                  onChange={(event) =>
                    setEditing({
                      ...editing,
                      email: event.target.value,
                    })
                  }
                  placeholder="corretor@email.com"
                />
              </div>
              <div>
                <Label htmlFor="prospect-phone">Telefone / WhatsApp</Label>
                <Input
                  id="prospect-phone"
                  value={editing.phone}
                  onChange={(event) =>
                    setEditing({
                      ...editing,
                      phone: event.target.value,
                    })
                  }
                  placeholder="(71) 99999-9999"
                />
              </div>
              <div>
                <Label>Cidade</Label>
                <Input
                  value={editing.city}
                  onChange={(event) =>
                    setEditing({
                      ...editing,
                      city: event.target.value,
                    })
                  }
                  placeholder="Recife"
                />
              </div>
              <div>
                <Label>Origem</Label>
                <Input
                  value={editing.source}
                  onChange={(event) =>
                    setEditing({
                      ...editing,
                      source: event.target.value,
                    })
                  }
                  placeholder="Indicação, Instagram, evento..."
                />
              </div>
              {editingProspect && getFormAnswerRows(editingProspect).length > 0 && (
                <div className="md:col-span-2 rounded-xl border border-gold/20 bg-gold/5 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        Respostas do formulário
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Dados recebidos automaticamente pelo forms de parceiros.
                      </p>
                    </div>
                    {editingProspect.submitted_at && (
                      <span className="rounded-full bg-gold/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-gold">
                        {formatDateTime(editingProspect.submitted_at)}
                      </span>
                    )}
                  </div>
                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    {getFormAnswerRows(editingProspect).map((answer) => (
                      <div className="rounded-lg bg-card/70 p-3" key={answer.label}>
                        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                          {answer.label}
                        </p>
                        <p className="mt-1 text-sm font-medium text-foreground">{answer.value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <Label>Etapa</Label>
                <Select
                  value={editing.stage}
                  onValueChange={(stage) =>
                    setEditing({
                      ...editing,
                      stage,
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {stages.map((stage) => (
                      <SelectItem value={stage.key} key={stage.key}>
                        {stage.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Prioridade</Label>
                <Select
                  value={editing.priority}
                  onValueChange={(priority) =>
                    setEditing({
                      ...editing,
                      priority,
                    })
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
              <div className="md:col-span-2">
                <Label>Próxima ação</Label>
                <Input
                  type="datetime-local"
                  value={editing.next_action_at}
                  onChange={(event) =>
                    setEditing({
                      ...editing,
                      next_action_at: event.target.value,
                    })
                  }
                />
              </div>
              <div className="md:col-span-2">
                <Label>Observações</Label>
                <Textarea
                  value={editing.notes}
                  onChange={(event) =>
                    setEditing({
                      ...editing,
                      notes: event.target.value,
                    })
                  }
                  placeholder="Ex.: prefere contato pela manhã, já trabalha com crédito imobiliário..."
                  rows={4}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Cancelar
            </Button>
            <Button className="gradient-primary text-primary-foreground" onClick={saveProspect}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(detailsProspect)}
        onOpenChange={(open) => !open && setDetailsProspect(null)}
      >
        <DialogContent className="max-w-3xl">
          {detailsProspect && (
            <>
              <DialogHeader>
                <DialogTitle>Detalhes do lead de parceiro</DialogTitle>
                <DialogDescription>
                  Cadastro recebido em{" "}
                  {formatDateTime(detailsProspect.submitted_at ?? detailsProspect.created_at)}.
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-5">
                <div className="flex flex-col gap-3 rounded-xl border bg-muted/20 p-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h3 className="text-xl font-semibold text-foreground">
                      {detailsProspect.full_name}
                    </h3>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Badge variant="outline">{stageLabel(detailsProspect.stage, stages)}</Badge>
                      <Badge variant="secondary">
                        {detailsProspect.source || "formulario_captacao_parceiros"}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 sm:items-end">
                    {detailsProspect.phone && (
                      <Button asChild className="gradient-primary text-primary-foreground">
                        <a
                          href={createProspectWhatsAppUrl(detailsProspect)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <MessageCircle className="mr-2 h-4 w-4" />
                          Chamar no WhatsApp
                        </a>
                      </Button>
                    )}
                    <Select
                      value={detailsProspect.stage}
                      onValueChange={(stage) => updateProspectStage(detailsProspect, stage)}
                    >
                      <SelectTrigger className="w-[220px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {stages.map((stage) => (
                          <SelectItem value={stage.key} key={stage.key}>
                            {stage.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <DetailItem label="Nome" value={detailsProspect.full_name} />
                  <DetailItem label="WhatsApp" value={detailsProspect.phone} />
                  <DetailItem label="Área de atuação" value={getProspectArea(detailsProspect)} />
                  <DetailItem
                    label="Outra área de atuação"
                    value={detailsProspect.outra_area_atuacao}
                  />
                  <DetailItem
                    label="Carteira de clientes"
                    value={detailsProspect.property_clients}
                  />
                  <DetailItem
                    label="Possui cliente precisando de crédito"
                    value={detailsProspect.has_potential_client}
                  />
                  <DetailItem
                    label="Principal interesse"
                    value={detailsProspect.principal_interesse}
                  />
                  <DetailItem
                    label="Data de cadastro"
                    value={formatDateTime(
                      detailsProspect.submitted_at ?? detailsProspect.created_at,
                    )}
                  />
                </div>
                {detailsProspect.notes && (
                  <div className="rounded-xl border bg-card/70 p-4">
                    <p className="text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">
                      Observações
                    </p>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-foreground">
                      {detailsProspect.notes}
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={stageDialogOpen} onOpenChange={setStageDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {stageEditing.key ? "Editar aba de prospecção" : "Nova aba de prospecção"}
            </DialogTitle>
            <DialogDescription>
              {stageEditing.key
                ? "Altere o nome e a descrição da etapa sem mover os prospects existentes."
                : "Crie uma nova etapa para organizar os prospects no Kanban."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div>
              <Label>Nome da aba *</Label>
              <Input
                value={stageEditing.label}
                onChange={(event) =>
                  setStageEditing({
                    ...stageEditing,
                    label: event.target.value,
                  })
                }
                placeholder="Ex.: Qualificação"
              />
            </div>
            <div>
              <Label>Descrição</Label>
              <Textarea
                value={stageEditing.description}
                onChange={(event) =>
                  setStageEditing({
                    ...stageEditing,
                    description: event.target.value,
                  })
                }
                placeholder="Explique quando um prospect deve ficar nesta etapa."
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setStageDialogOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              className="gradient-primary text-primary-foreground"
              onClick={saveStage}
            >
              {stageEditing.key ? (
                <Pencil className="h-4 w-4 mr-2" />
              ) : (
                <Plus className="h-4 w-4 mr-2" />
              )}
              {stageEditing.key ? "Salvar nome" : "Criar aba"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
function ProspectColumn({ stage, count, children, onAdd, onEdit, canDelete, onDelete }) {
  const {
    attributes,
    isOver,
    listeners,
    setNodeRef: setSortNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: stageSortableId(stage.key),
    data: {
      type: "stage",
      key: stage.key,
    },
  });
  return (
    <section
      ref={setSortNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={cn(
        "w-[calc(100vw-2rem)] max-w-[320px] flex-shrink-0 rounded-lg border-2 transition-all bg-secondary/35",
        isOver ? "border-gold bg-gold/5" : "border-transparent",
        isDragging && "opacity-70",
      )}
    >
      <div className="p-3 border-b bg-card rounded-t-lg sticky top-0 z-10">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold text-sm text-foreground">{stage.label}</h2>
              <span className="text-[10px] font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                {count}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1 leading-snug">
              {stage.description}
            </p>
          </div>
          <div className="flex items-center">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8 text-muted-foreground"
              title="Editar nome da aba"
              onClick={(event) => {
                event.stopPropagation();
                onEdit();
              }}
            >
              <Pencil className="h-4 w-4" />
            </Button>
            {canDelete && (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                title="Excluir aba"
                onClick={(event) => {
                  event.stopPropagation();
                  onDelete();
                }}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8 cursor-grab active:cursor-grabbing text-muted-foreground"
              title="Mover aba"
              {...attributes}
              {...listeners}
            >
              <GripVertical className="h-4 w-4" />
            </Button>
            <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={onAdd}>
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
      <div className="p-2 space-y-2 min-h-[260px]">{children}</div>
    </section>
  );
}
function ProspectCard({ prospect, dragging, onEdit, onDelete, onConvert, onCopyPhone, onDiscard }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: prospect.id,
    data: {
      type: "prospect",
      stage: prospect.stage,
    },
  });
  const nextAction = formatDateTime(prospect.next_action_at);
  const formAnswers = getFormAnswerRows(prospect);
  const cameFromPartnerForm =
    prospect.source === "landing_parceiros_ferreira_costa_capital" ||
    prospect.source === "formulario_captacao_parceiros";
  return (
    <Card
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={cn(
        "p-4 bg-card border-border/70 hover:border-gold/50 hover:shadow-elegant transition-all cursor-grab active:cursor-grabbing",
        (isDragging || dragging) && "opacity-60 rotate-1 shadow-lift",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onEdit();
          }}
          className="text-left min-w-0"
        >
          <h3 className="font-semibold text-sm text-foreground leading-snug line-clamp-2">
            {prospect.full_name}
          </h3>
          <div className="mt-1 inline-flex items-center rounded-full bg-gold/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-gold">
            {PRIORITY_LABELS[prospect.priority]}
          </div>
          {cameFromPartnerForm && (
            <div className="mt-1.5 inline-flex items-center rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-success">
              Forms
            </div>
          )}
        </button>
        <GripVertical className="h-4 w-4 text-muted-foreground/60 flex-shrink-0" />
      </div>
      <div className="mt-3 space-y-1.5 text-xs text-muted-foreground">
        {prospect.email && (
          <div className="flex items-center gap-2 min-w-0">
            <Mail className="h-3.5 w-3.5 flex-shrink-0" />
            <span className="truncate">{prospect.email}</span>
          </div>
        )}
        {prospect.phone && (
          <div className="flex items-center gap-2">
            <Phone className="h-3.5 w-3.5 flex-shrink-0" />
            <a
              href={createProspectWhatsAppUrl(prospect)}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-primary hover:underline"
              title="Abrir conversa no WhatsApp"
              onClick={(event) => event.stopPropagation()}
              onPointerDown={(event) => event.stopPropagation()}
            >
              {prospect.phone}
            </a>
            <button
              type="button"
              className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-gold hover:bg-gold/10"
              title="Copiar número"
              onClick={(event) => {
                event.stopPropagation();
                onCopyPhone();
              }}
            >
              Copiar
            </button>
          </div>
        )}
        {prospect.city && (
          <div className="flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5 flex-shrink-0" />
            <span>{prospect.city}</span>
          </div>
        )}
        {nextAction && (
          <div className="flex items-center gap-2 text-gold">
            <CalendarClock className="h-3.5 w-3.5 flex-shrink-0" />
            <span>{nextAction}</span>
          </div>
        )}
      </div>
      {formAnswers.length > 0 && (
        <div className="mt-3 rounded-lg border border-gold/15 bg-gold/5 p-2.5">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-gold">
            Respostas do forms
          </p>
          <div className="space-y-1.5">
            {formAnswers.slice(0, 4).map((answer) => (
              <div className="text-xs leading-5" key={answer.label}>
                <span className="font-medium text-foreground">
                  {answer.label}
                  {": "}
                </span>
                <span className="text-muted-foreground">{answer.value}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {prospect.notes && (
        <p className="mt-3 rounded-md bg-muted/45 p-2 text-xs text-muted-foreground line-clamp-3">
          {prospect.notes}
        </p>
      )}
      <div className="mt-4 flex items-center gap-2 border-t pt-3">
        <Button
          size="sm"
          variant="outline"
          className="h-8 flex-1"
          onClick={(event) => {
            event.stopPropagation();
            onEdit();
          }}
        >
          Editar
        </Button>
        <Button
          size="icon"
          variant="outline"
          className="h-8 w-8 text-success hover:text-success"
          title="Converter em corretor"
          onClick={(event) => {
            event.stopPropagation();
            onConvert();
          }}
        >
          <UserCheck className="h-3.5 w-3.5" />
        </Button>
        {prospect.phone && (
          <Button
            size="icon"
            variant="outline"
            className="h-8 w-8 text-gold hover:text-gold"
            title="Copiar número"
            onClick={(event) => {
              event.stopPropagation();
              onCopyPhone();
            }}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
        )}
        <Button
          size="icon"
          variant="outline"
          className="h-8 w-8 text-muted-foreground hover:text-destructive"
          title="Enviar para descartado"
          onClick={(event) => {
            event.stopPropagation();
            onDiscard();
          }}
        >
          <CircleX className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="icon"
          variant="outline"
          className="h-8 w-8 text-destructive hover:text-destructive"
          onClick={(event) => {
            event.stopPropagation();
            onDelete();
          }}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </Card>
  );
}
function stageLabel(stage, stages) {
  return stages.find((item) => item.key === stage)?.label ?? LEGACY_STAGE_LABELS[stage] ?? stage;
}
function getDiscardStage(stages) {
  return (
    stages.find((stage) => stage.key === "descartado") ??
    stages.find((stage) => stage.key === "sem_interesse") ??
    stages.find((stage) => normalizeSearch(stage.label).includes("descartado"))
  );
}
function DetailItem({ label, value }) {
  return (
    <div className="rounded-xl border bg-card/70 p-4">
      <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-sm font-medium text-foreground">{value || "—"}</p>
    </div>
  );
}
function getProspectArea(prospect) {
  if (prospect.partner_role === "Outro" && prospect.outra_area_atuacao) {
    return prospect.outra_area_atuacao;
  }
  return prospect.partner_role ?? "";
}
function uniqueOptions(values) {
  return Array.from(new Set(values.map((value) => value?.trim()).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, "pt-BR"),
  );
}
function normalizeSearch(value) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}
function getProspectSearchText(prospect) {
  const formValues = getFormAnswerRows(prospect).map((answer) => `${answer.label} ${answer.value}`);
  return [
    prospect.full_name,
    prospect.phone,
    prospect.email,
    prospect.city,
    prospect.notes,
    prospect.source,
    prospect.submission_page,
    ...formValues,
  ]
    .filter(Boolean)
    .join(" ");
}
function createProspectWhatsAppUrl(prospect) {
  const digits = (prospect.phone ?? "").replace(/\D/g, "");
  const phone = digits.startsWith("55") ? digits : `55${digits}`;
  return `https://web.whatsapp.com/send?phone=${phone}`;
}
function mergeStageDefinitions(stageRows, prospects) {
  const byKey = new Map();
  stageRows
    .map((stage, index) => ({
      ...stage,
      description: stage.description ?? "",
      sort_order: Number(stage.sort_order ?? (index + 1) * 10),
    }))
    .forEach((stage) => byKey.set(stage.key, stage));
  prospects.forEach((prospect) => {
    if (byKey.has(prospect.stage)) return;
    byKey.set(prospect.stage, {
      key: prospect.stage,
      label: humanizeStageKey(prospect.stage),
      description: "Etapa encontrada em prospects existentes",
      sort_order: byKey.size * 10 + 10,
    });
  });
  return Array.from(byKey.values()).sort((a, b) => a.sort_order - b.sort_order);
}
function makeUniqueStageKey(label, stages) {
  const base = slugifyStageKey(label) || `etapa-${Date.now()}`;
  const existing = new Set(stages.map((stage) => stage.key));
  if (!existing.has(base)) return base;
  let index = 2;
  while (existing.has(`${base}-${index}`)) index++;
  return `${base}-${index}`;
}
function slugifyStageKey(value) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
function humanizeStageKey(value) {
  return value.replace(/[-_]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}
function normalizeForm(form, userId) {
  return {
    full_name: form.full_name.trim(),
    email: cleanOptional(form.email),
    phone: cleanOptional(form.phone),
    city: cleanOptional(form.city),
    source: cleanOptional(form.source),
    notes: cleanOptional(form.notes),
    stage: form.stage,
    priority: form.priority,
    next_action_at: form.next_action_at ? new Date(form.next_action_at).toISOString() : null,
    created_by: userId ?? null,
  };
}
function cleanOptional(value) {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}
function getFormAnswerRows(prospect) {
  return [
    {
      label: "Área de atuação",
      value: getProspectArea(prospect),
    },
    {
      label: "Carteira de clientes",
      value: prospect.property_clients,
    },
    {
      label: "Cliente precisa de crédito",
      value: prospect.has_potential_client,
    },
    {
      label: "Principal interesse",
      value: prospect.principal_interesse,
    },
    {
      label: "Indicações por mês",
      value: prospect.monthly_volume,
    },
    {
      label: "Crédito com garantia",
      value: prospect.credit_experience,
    },
    {
      label: "Aceita reunião",
      value: prospect.meeting_consent,
    },
  ].filter((answer) => Boolean(answer.value));
}
function cleanPhone(value) {
  let trimmed = value.trim().replace(/\.0$/, "");
  const numericValue = trimmed.replace(",", ".");
  if (/^\d+(\.\d+)?e\+?\d+$/i.test(numericValue)) {
    trimmed = Number(numericValue).toFixed(0);
  }
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 11)
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  if (digits.length === 10)
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return trimmed ? trimmed : null;
}
function toDateTimeLocal(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 6e4);
  return offsetDate.toISOString().slice(0, 16);
}
function formatDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  }).format(date);
}
async function parseProspectsFile(file) {
  const fileName = file.name.toLowerCase();
  if (fileName.endsWith(".xlsx")) {
    return parseXlsx(await file.arrayBuffer());
  }
  if (fileName.endsWith(".csv")) {
    return parseCsv(await file.text());
  }
  throw new Error("Envie um arquivo .xlsx ou .csv.");
}
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const delimiter = detectCsvDelimiter(text);
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];
    if (char === '"' && quoted && next === '"') {
      field += '"';
      i++;
      continue;
    }
    if (char === '"') {
      quoted = !quoted;
      continue;
    }
    if (char === delimiter && !quoted) {
      row.push(field.trim());
      field = "";
      continue;
    }
    if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") i++;
      row.push(field.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      field = "";
      continue;
    }
    field += char;
  }
  row.push(field.trim());
  if (row.some(Boolean)) rows.push(row);
  const [headers = [], ...lines] = rows;
  const keys = headers.map(normalizeHeader);
  return lines.map((line) =>
    keys.reduce((acc, key, index) => {
      acc[key] = line[index] ?? "";
      return acc;
    }, {}),
  );
}
async function parseXlsx(buffer) {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(buffer);
  const sharedStrings = await readSharedStrings(zip);
  const sheetPath = await getFirstWorksheetPath(zip);
  const sheetFile = zip.file(sheetPath);
  if (!sheetFile) throw new Error("Não consegui localizar a primeira aba do Excel.");
  const sheetDoc = parseXml(await sheetFile.async("text"));
  const rows = Array.from(sheetDoc.getElementsByTagName("row"))
    .map((row) => {
      const cells = [];
      Array.from(row.getElementsByTagName("c")).forEach((cell, index) => {
        const reference = cell.getAttribute("r") ?? "";
        const columnIndex = getColumnIndex(reference) ?? index;
        cells[columnIndex] = readCellValue(cell, sharedStrings);
      });
      return cells.map((value) => value ?? "");
    })
    .filter((row) => row.some(Boolean));
  const headerIndex = rows.findIndex((row) =>
    row.some((value) =>
      ["cliente", "nome", "nome_completo", "corretor", "telefone"].includes(normalizeHeader(value)),
    ),
  );
  if (headerIndex < 0) {
    throw new Error("Não encontrei cabeçalho na planilha. Use colunas como Cliente e Telefone.");
  }
  const keys = rows[headerIndex].map(normalizeHeader);
  return rows.slice(headerIndex + 1).map((line) =>
    keys.reduce((acc, key, index) => {
      if (key) acc[key] = line[index] ?? "";
      return acc;
    }, {}),
  );
}
async function readSharedStrings(zip) {
  const sharedFile = zip.file("xl/sharedStrings.xml");
  if (!sharedFile) return [];
  const doc = parseXml(await sharedFile.async("text"));
  return Array.from(doc.getElementsByTagName("si")).map((item) => item.textContent ?? "");
}
async function getFirstWorksheetPath(zip) {
  const workbookFile = zip.file("xl/workbook.xml");
  if (!workbookFile) return "xl/worksheets/sheet1.xml";
  const workbookDoc = parseXml(await workbookFile.async("text"));
  const firstSheet = workbookDoc.getElementsByTagName("sheet")[0];
  const relId =
    firstSheet?.getAttribute("r:id") ??
    firstSheet?.getAttributeNS(
      "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
      "id",
    );
  const relsFile = zip.file("xl/_rels/workbook.xml.rels");
  if (!relId || !relsFile) return "xl/worksheets/sheet1.xml";
  const relsDoc = parseXml(await relsFile.async("text"));
  const relationship = Array.from(relsDoc.getElementsByTagName("Relationship")).find(
    (item) => item.getAttribute("Id") === relId,
  );
  const target = relationship?.getAttribute("Target") ?? "worksheets/sheet1.xml";
  if (target.startsWith("/xl/")) return target.slice(1);
  if (target.startsWith("xl/")) return target;
  return `xl/${target.replace(/^\/+/, "")}`;
}
function parseXml(text) {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const error = doc.getElementsByTagName("parsererror")[0];
  if (error) throw new Error("Não consegui ler o XML interno da planilha.");
  return doc;
}
function readCellValue(cell, sharedStrings) {
  const type = cell.getAttribute("t");
  if (type === "inlineStr") return cell.getElementsByTagName("t")[0]?.textContent?.trim() ?? "";
  const raw = cell.getElementsByTagName("v")[0]?.textContent ?? "";
  if (type === "s") return (sharedStrings[Number(raw)] ?? "").trim();
  return raw.trim();
}
function getColumnIndex(reference) {
  const letters = reference.match(/[A-Z]+/)?.[0];
  if (!letters) return null;
  return [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}
function detectCsvDelimiter(text) {
  const firstLine = text.split(/\r?\n/).find(Boolean) ?? "";
  return firstLine.split(";").length > firstLine.split(",").length ? ";" : ",";
}
function normalizeHeader(header) {
  return header
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}
function pick(row, keys) {
  for (const key of keys) {
    if (row[key]) return row[key];
  }
  return "";
}
function importRowToProspect(row, userId) {
  const hasClientColumn = Boolean(row.cliente);
  const fullName = pick(
    row,
    hasClientColumn
      ? ["cliente", "nome", "nome_completo", "full_name", "name"]
      : ["corretor", "cliente", "nome", "nome_completo", "full_name", "name"],
  ).trim();
  const indicatedBy =
    pick(row, ["indicacao", "indicado_por", "indicador", "responsavel"]) ||
    (hasClientColumn ? pick(row, ["corretor"]) : "");
  const importedNotes = pick(row, [
    "observacoes",
    "observacao",
    "notes",
    "nota",
    "comentario",
    "comentarios",
  ]);
  const notes = [indicatedBy ? `Corretor indicado na planilha: ${indicatedBy}` : "", importedNotes]
    .filter(Boolean)
    .join("\n");
  return {
    full_name: fullName,
    email: cleanOptional(pick(row, ["email", "e_mail", "mail"])),
    phone: cleanPhone(pick(row, ["telefone", "whatsapp", "phone", "celular", "contato"])),
    city: cleanOptional(pick(row, ["cidade", "city", "municipio"])),
    source: cleanOptional(pick(row, ["origem", "source", "canal"]) || indicatedBy),
    notes: cleanOptional(notes),
    stage: "novo",
    priority: normalizePriority(pick(row, ["prioridade", "priority"])),
    created_by: userId ?? null,
  };
}
function filterDuplicateProspects(rows, existing) {
  const seenPhones = new Set();
  const seenNamesWithoutPhone = new Set();
  existing.forEach((prospect) => {
    const phoneKey = normalizePhoneKey(prospect.phone);
    if (phoneKey) seenPhones.add(phoneKey);
    const nameKey = normalizeDuplicateName(prospect.full_name);
    if (!phoneKey && nameKey) seenNamesWithoutPhone.add(nameKey);
  });
  let skipped = 0;
  const items = rows.filter((prospect) => {
    const phoneKey = normalizePhoneKey(prospect.phone);
    const nameKey = normalizeDuplicateName(prospect.full_name);
    const isDuplicate = phoneKey
      ? seenPhones.has(phoneKey)
      : Boolean(nameKey && seenNamesWithoutPhone.has(nameKey));
    if (isDuplicate) {
      skipped += 1;
      return false;
    }
    if (phoneKey) seenPhones.add(phoneKey);
    else if (nameKey) seenNamesWithoutPhone.add(nameKey);
    return true;
  });
  return {
    items,
    skipped,
  };
}
function normalizePriority(value) {
  const normalized = normalizeHeader(value);
  if (normalized === "alta") return "alta";
  if (normalized === "baixa") return "baixa";
  return "media";
}
function normalizePhoneKey(value) {
  if (!value) return "";
  const formatted = cleanPhone(value) ?? value;
  return formatted.replace(/\D/g, "");
}
function normalizeDuplicateName(value) {
  return normalizeHeader(value ?? "")
    .replace(/_/g, " ")
    .trim();
}
function stageSortableId(key) {
  return `stage:${key}`;
}
export { BrokerProspectsPage };
