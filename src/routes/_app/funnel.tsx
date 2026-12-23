import { BankPortfolioImport } from "@/components/BankPortfolioImport";
import { Button } from "@/components/ui/button";
import { bankCall } from "@/lib/bank-integration/browser";
import { banks, type Bank, type BankOperation } from "@/lib/bank-integration/contract";
import { readAllRows } from "@/lib/read-all-rows";
import { QueryFeedback } from "@/components/QueryFeedback";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
  useDroppable,
  useDraggable,
} from "@dnd-kit/core";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { fmtBRL, STATUS_LABELS, STATUS_ORDER } from "@/lib/format";
import { toast } from "sonner";
import { GripVertical, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";

export const Route = createFileRoute("/_app/funnel")({ component: FunnelPage });

type Lead = {
  id: string;
  client_name: string;
  status: string;
  desired_credit: number | null;
  client_type: string;
  city: string | null;
  operation?: BankOperation;
  leadId?: string;
};
type BankBoard = {
  cards: (BankOperation & { leads: Pick<Lead, "client_name" | "client_type" | "city"> })[];
  rules: { institution: Bank; bank_status: string; stage: string }[];
};

function FunnelPage() {
  const qc = useQueryClient();
  const { role } = useAuth();
  const canEdit = role === "admin" || role === "gerente";
  const [view, setView] = useState<"leads" | "banks">("leads");
  const showBanks = role === "admin" && view === "banks";
  const board = useQuery({
    queryKey: ["bank-board"],
    enabled: showBanks,
    queryFn: ({ signal }) => bankCall<BankBoard>({ action: "board" }, signal),
    refetchInterval: 15000,
  });
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const funnel = useQuery({
    retry: false,
    networkMode: "always",
    queryKey: ["funnel"],
    queryFn: async ({ signal }): Promise<Lead[]> => {
      const rows = await readAllRows((after, limit) => {
        const query = supabase
          .from("leads")
          .select("id, client_name, status, desired_credit, client_type, city, updated_at");
        return (after ? query.gt("id", after) : query)
          .order("id")
          .limit(limit)
          .abortSignal(signal)
          .retry(false);
      });
      return rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    },
  });
  const leads: Lead[] = showBanks
    ? (board.data?.cards ?? []).map((operation) => ({
        ...operation.leads,
        id: operation.id,
        leadId: operation.lead_id,
        status:
          operation.mode === "automatic" &&
          operation.proposal_id &&
          operation.revision > 0 &&
          !board.data?.rules.some(
            (rule) =>
              rule.institution === operation.institution &&
              rule.bank_status === operation.bank_data.normalized_status,
          )
            ? "mapping_pending"
            : operation.stage,
        desired_credit: operation.bank_data.credit?.requested_amount
          ? Number(operation.bank_data.credit.requested_amount)
          : null,
        operation,
      }))
    : (funnel.data ?? []);

  async function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    if (!canEdit) return;
    const { active, over } = e;
    if (!over) return;
    const newStatus = String(over.id);
    const lead = leads.find((l) => l.id === active.id);
    if (!lead || lead.status === newStatus) return;
    if (lead.operation) {
      try {
        await bankCall({
          action: "stage",
          lead: lead.leadId,
          institution: lead.operation.institution,
          operation: lead.operation.id,
          stage: newStatus,
        });
        void qc.invalidateQueries({ queryKey: ["bank-board"] });
        toast.success(`${banks[lead.operation.institution]} → ${STATUS_LABELS[newStatus]}`);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Não foi possível mover a operação.");
      }
      return;
    }

    qc.setQueryData<Lead[]>(["funnel"], (old) =>
      (old ?? []).map((l) => (l.id === lead.id ? { ...l, status: newStatus } : l)),
    );

    const { error } = await supabase
      .from("leads")
      .update({ status: newStatus as Lead["status"] as never })
      .eq("id", lead.id);
    if (error) {
      toast.error("Erro ao mover", { description: error.message });
      qc.invalidateQueries({ queryKey: ["funnel"] });
    } else {
      toast.success(`${lead.client_name} → ${STATUS_LABELS[newStatus]}`);
      for (const key of [
        "leads-list",
        "reports-leads",
        "dashboard-totals",
        "broker-dashboard",
        "pending-center",
      ]) {
        void qc.invalidateQueries({ queryKey: [key] });
      }
    }
  }

  const activeLead = leads.find((l) => l.id === activeId);

  const description = showBanks
    ? "Acompanhe as propostas vinculadas aos leads da Ferreira Costa Capital."
    : canEdit
      ? "Arraste os cards entre as etapas para atualizar o status"
      : "Acompanhe a evolução dos leads pelas etapas. Apenas administradores podem mover cards.";

  return (
    <PageContainer className="max-w-none">
      <PageHeader
        title={showBanks ? "Operações bancárias" : "Funil Comercial"}
        description={description}
        actions={
          role === "admin" ? (
            <div className="flex flex-wrap gap-2">
              <Button variant={showBanks ? "outline" : "default"} onClick={() => setView("leads")}>
                Leads comerciais
              </Button>
              <Button variant={showBanks ? "default" : "outline"} onClick={() => setView("banks")}>
                Operações bancárias
              </Button>
            </div>
          ) : !canEdit ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-muted text-muted-foreground border border-border">
              <Lock className="h-3 w-3" /> Somente leitura
            </span>
          ) : undefined
        }
      />

      {showBanks && board.isSuccess && !leads.length && (
        <Card className="mb-4 p-4">
          <h2 className="font-semibold">Nenhuma proposta vinculada</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Abra a Central de Importação para revisar as carteiras lidas pelo motor e aprovar os
            vínculos.
          </p>
        </Card>
      )}
      {showBanks && <BankPortfolioImport />}
      {showBanks && board.data && <BankRules rules={board.data.rules} />}
      {(showBanks ? board : funnel).isError || (showBanks ? board : funnel).isPending ? (
        <QueryFeedback
          error={(showBanks ? board : funnel).error}
          onRetry={() => void (showBanks ? board : funnel).refetch()}
        />
      ) : showBanks && !leads.length ? null : (
        <DndContext
          sensors={sensors}
          onDragStart={(e: DragStartEvent) => {
            if (canEdit) setActiveId(String(e.active.id));
          }}
          onDragEnd={onDragEnd}
        >
          <div className="flex gap-4 overflow-x-auto pb-4 -mx-2 px-2">
            {(showBanks ? [...STATUS_ORDER, "mapping_pending"] : STATUS_ORDER).map((status) => {
              const colLeads = leads.filter((l) => l.status === status);
              const total = colLeads.reduce((s, l) => s + Number(l.desired_credit || 0), 0);
              return (
                <KanbanColumn
                  key={status}
                  status={status}
                  count={colLeads.length}
                  total={total}
                  canEdit={canEdit && status !== "mapping_pending"}
                >
                  {colLeads.map((l) => (
                    <KanbanCard key={l.id} lead={l} canEdit={canEdit} />
                  ))}
                </KanbanColumn>
              );
            })}
          </div>

          <DragOverlay>
            {activeLead && canEdit && <KanbanCard lead={activeLead} canEdit dragging />}
          </DragOverlay>
        </DndContext>
      )}
    </PageContainer>
  );
}

function KanbanColumn({
  status,
  children,
  count,
  total,
  canEdit,
}: {
  status: string;
  children: React.ReactNode;
  count: number;
  total: number;
  canEdit: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status, disabled: !canEdit });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "w-[300px] flex-shrink-0 rounded-lg border-2 transition-all",
        isOver && canEdit ? "border-gold bg-gold/5" : "border-transparent bg-secondary/40",
      )}
    >
      <div className="p-3 border-b bg-card rounded-t-lg sticky top-0">
        <div className="flex items-center justify-between mb-1">
          <h3 className="font-semibold text-sm text-primary">
            {status === "mapping_pending" ? "Mapeamento pendente" : STATUS_LABELS[status]}
          </h3>
          <span className="text-xs font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-full">
            {count}
          </span>
        </div>
        <div className="text-xs text-muted-foreground">{fmtBRL(total)}</div>
      </div>
      <div className="p-2 space-y-2 min-h-[200px]">{children}</div>
    </div>
  );
}

function KanbanCard({
  lead,
  dragging,
  canEdit,
}: {
  lead: Lead;
  dragging?: boolean;
  canEdit: boolean;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: lead.id,
    disabled: !canEdit,
  });
  return (
    <Card
      ref={setNodeRef}
      {...(canEdit ? attributes : {})}
      {...(canEdit ? listeners : {})}
      className={cn(
        "p-3 border-border/60 hover:shadow-elegant hover:border-gold/50 transition-all bg-card",
        canEdit ? "cursor-grab active:cursor-grabbing" : "cursor-default",
        (isDragging || dragging) && "opacity-60 shadow-lift rotate-2",
      )}
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <Link
          to="/leads/$id"
          params={{ id: lead.leadId ?? lead.id }}
          onClick={(e) => e.stopPropagation()}
          className="font-semibold text-sm leading-tight hover:text-primary line-clamp-2"
        >
          {lead.client_name}
        </Link>
        {canEdit && <GripVertical className="h-4 w-4 text-muted-foreground/50 flex-shrink-0" />}
      </div>
      {lead.operation && (
        <p className="mb-2 text-xs font-medium">
          {banks[lead.operation.institution]} ·{" "}
          {lead.operation.proposal_id && `#${lead.operation.proposal_id} · `}
          {!lead.operation.active && "Histórica · "}
          {lead.operation.mode === "automatic" ? "Automático" : "Manual"}
          {lead.operation.bank_data.raw_status && " · " + lead.operation.bank_data.raw_status}
        </p>
      )}
      <div className="flex items-center justify-between">
        <span
          className={cn(
            "text-[10px] font-bold px-1.5 py-0.5 rounded",
            lead.client_type === "PJ" ? "bg-primary/10 text-primary" : "bg-gold/15 text-gold-text",
          )}
        >
          {lead.client_type}
        </span>
        <span className="text-xs font-bold text-primary">
          {lead.desired_credit == null && lead.operation ? "—" : fmtBRL(lead.desired_credit)}
        </span>
      </div>
      {lead.city && <div className="text-xs text-muted-foreground mt-1">{lead.city}</div>}
    </Card>
  );
}

function BankRules({ rules }: { rules: BankBoard["rules"] }) {
  const cache = useQueryClient();
  const [institution, setInstitution] = useState<Bank>("creditas");
  const [status, setStatus] = useState("");
  const [stage, setStage] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(bank: Bank, raw: string, next: string | null) {
    setBusy(true);
    try {
      await bankCall({ action: "rule", institution: bank, status: raw, stage: next });
      await cache.invalidateQueries({ queryKey: ["bank-board"] });
      toast.success("Regra atualizada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Regra indisponível.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="mb-4 rounded-lg border p-3">
      <summary className="cursor-pointer font-medium">Regras de movimentação bancária</summary>
      <ul className="my-3 space-y-1 text-sm">
        {rules.map((rule) => (
          <li
            className="flex flex-wrap items-center gap-2"
            key={rule.institution + rule.bank_status}
          >
            <span>
              {banks[rule.institution]} · {rule.bank_status} → {STATUS_LABELS[rule.stage]}
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => void save(rule.institution, rule.bank_status, null)}
            >
              Remover
            </Button>
          </li>
        ))}
      </ul>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save(institution, status, stage);
        }}
      >
        <label>
          Instituição
          <select
            className="block rounded border p-1"
            value={institution}
            onChange={(event) => setInstitution(event.target.value as Bank)}
          >
            {Object.entries(banks).map(([id, name]) => (
              <option value={id} key={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status normalizado do banco
          <input
            className="block rounded border p-1"
            value={status}
            pattern="[A-Z_]{1,50}"
            required
            onChange={(event) => setStatus(event.target.value.toUpperCase())}
          />
        </label>
        <label>
          Etapa do CRM
          <select
            className="block rounded border p-1"
            value={stage}
            required
            onChange={(event) => setStage(event.target.value)}
          >
            <option value="">Selecione</option>
            {STATUS_ORDER.map((id) => (
              <option key={id} value={id}>
                {STATUS_LABELS[id]}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" disabled={busy}>
          Salvar regra
        </Button>
      </form>
    </details>
  );
}
