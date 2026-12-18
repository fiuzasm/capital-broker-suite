import { NextcloudLeadFolder } from "@/components/NextcloudLeadFolder";
import { LeadBanking } from "@/components/LeadBanking";
import { clearContactIntent, contactIntent } from "@/lib/contact-intent";
import type { FormEvent } from "react";
import type { Tables } from "@/integrations/supabase/types";
import { assertQuery } from "@/lib/query-failure";
import { QueryFeedback } from "@/components/QueryFeedback";
import { readAllRows } from "@/lib/read-all-rows";
import { LeadOperationDetails } from "@/components/LeadOperationDetails";
import { AdminStepUp } from "@/components/AdminStepUp";
import { partnerRpc } from "@/lib/partner-operations/operator";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/StatusBadge";
import { fmtBRL, fmtDate } from "@/lib/format";
import {
  ArrowLeft,
  Upload,
  Download,
  Trash2,
  FileText,
  User,
  Phone,
  Mail,
  MapPin,
  Building2,
  Loader2,
  History,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  Sparkles,
  TrendingUp,
  CheckCircle2,
  XCircle,
  Calendar,
  MessageCircle,
  Save,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import {
  computePreAnalysis,
  smartChecklist,
  matchBanks,
  type DocReq,
  type BankCriteria,
} from "@/lib/preAnalysis";
import { SimulatorForm } from "@/components/credit-simulator/CreditProductSimulator.jsx";
import { productForOperation } from "@/lib/legacy-credit/lead-product";
import { cn } from "@/lib/utils";
import { LeadAuditTimeline } from "@/components/LeadAuditTimeline";

// Classifica o doc em uma seção lógica para exibição/download organizado.
const SECTIONS = ["Cliente", "Cônjuge", "Imóvel", "Empresa", "Outros"] as const;
type Section = (typeof SECTIONS)[number];
function sectionFor(docName: string): Section {
  const n = docName.toLowerCase();
  if (
    n.includes("cônjuge") ||
    n.includes("conjuge") ||
    n.includes("união estável") ||
    n.includes("uniao estavel") ||
    n.includes("casamento")
  )
    return "Cônjuge";
  if (
    n.includes("imóvel") ||
    n.includes("imovel") ||
    n.includes("matrícula") ||
    n.includes("matricula") ||
    n.includes("iptu") ||
    n.includes("financiamento") ||
    n.includes("saldo devedor") ||
    n.includes("certidão negativa")
  )
    return "Imóvel";
  if (
    n.includes("contrato social") ||
    n.includes("faturamento") ||
    n.includes("cnpj") ||
    n.includes("balanço") ||
    n.includes("balanco")
  )
    return "Empresa";
  if (
    n.includes("rg") ||
    n.includes("cnh") ||
    n.includes("cpf") ||
    n.includes("residência") ||
    n.includes("residencia") ||
    n.includes("renda")
  )
    return "Cliente";
  return "Outros";
}
const SECTION_STYLE: Record<Section, string> = {
  Cliente: "bg-primary/10 text-primary border-primary/20",
  Cônjuge: "bg-pink-500/10 text-pink-700 border-pink-500/20",
  Imóvel: "bg-emerald-500/10 text-emerald-700 border-emerald-500/20",
  Empresa: "bg-blue-500/10 text-blue-700 border-blue-500/20",
  Outros: "bg-muted text-muted-foreground border-border",
};
// Mostra o nome real (cliente/cônjuge) quando disponível, mantendo o rótulo da seção como contexto
function sectionLabel(section: Section, lead: any): string {
  if (section === "Cliente" && lead?.client_name) return lead.client_name;
  if (section === "Cônjuge" && lead?.spouse_name) return lead.spouse_name;
  return section;
}
function slugify(s: string) {
  return (
    (s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\w\-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 60) || "documentos"
  );
}

export const Route = createFileRoute("/_app/leads/$id")({ component: LeadDetail });

type DocVersion = {
  id: string;
  lead_id: string;
  doc_name: string;
  file_path: string;
  original_filename: string;
  version: number;
  size_bytes: number | null;
  mime_type: string | null;
  is_current: boolean;
  uploaded_by: string | null;
  created_at: string;
};
type DocGroup = { doc_name: string; current: DocVersion; history: DocVersion[] };

function LeadDetail() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const { user, role } = useAuth();
  const canBulkDownload = role === "admin" || role === "gerente";
  const [downloadingZip, setDownloadingZip] = useState<string | null>(null); // "__all__" ou nome da seção
  const newFileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [tab, setTab] = useState("overview");
  const [needsArchiveMfa, setNeedsArchiveMfa] = useState(false);
  const [replacingDocName, setReplacingDocName] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [generatingDefense, setGeneratingDefense] = useState(false);

  const leadQuery = useQuery({
    retry: false,
    networkMode: "always",
    queryKey: ["lead-detail", id],
    queryFn: async ({ signal }) =>
      assertQuery(
        await supabase
          .from("leads")
          .select("*, brokers(full_name, email, phone), banks(name), products(name)")
          .eq("id", id)
          .abortSignal(signal)
          .retry(false)
          .maybeSingle(),
      ),
  });
  const lead = leadQuery.data;

  const {
    data: groups = [],
    isLoading: docsLoading,
    error: docsError,
    refetch: reloadDocs,
  } = useQuery({
    queryKey: ["lead-doc-versions", id],
    enabled: !!lead && !leadQuery.isError,
    queryFn: async ({ signal }): Promise<DocGroup[]> => {
      const data = await readAllRows((after, limit) => {
        const query = supabase
          .from("document_versions")
          .select("*")
          .eq("lead_id", id)
          .is("archived_at", null);
        return (after ? query.gt("id", after) : query)
          .order("id")
          .limit(limit)
          .abortSignal(signal)
          .retry(false);
      });
      const map = new Map<string, DocVersion[]>();
      (data ?? []).forEach((v) => {
        const arr = map.get(v.doc_name) ?? [];
        arr.push(v as DocVersion);
        map.set(v.doc_name, arr);
      });
      const result: DocGroup[] = [];
      map.forEach((versions, doc_name) => {
        const sorted = versions.sort((a, b) => b.version - a.version);
        const current = sorted.find((v) => v.is_current) ?? sorted[0];
        result.push({ doc_name, current, history: sorted.filter((v) => v.id !== current.id) });
      });
      return result.sort((a, b) => a.doc_name.localeCompare(b.doc_name));
    },
  });

  const { data: requirements = [] } = useQuery({
    queryKey: ["doc-requirements"],
    enabled: !!lead && !leadQuery.isError,
    queryFn: async () =>
      ((await supabase.from("document_requirements").select("*").eq("active", true)).data ??
        []) as DocReq[],
  });

  const { data: banks = [] } = useQuery({
    queryKey: ["banks-active"],
    enabled: !!lead && !leadQuery.isError,
    queryFn: async () =>
      ((await supabase.from("banks").select("*").eq("active", true)).data ?? []) as BankCriteria[],
  });

  const { data: contactLogs = [] } = useQuery({
    queryKey: ["contact-logs", id],
    enabled: !!lead && !leadQuery.isError,
    queryFn: async () =>
      (
        await supabase
          .from("contact_logs")
          .select("*")
          .eq("lead_id", id)
          .order("created_at", { ascending: false })
      ).data ?? [],
  });

  const { data: tasks = [] } = useQuery({
    queryKey: ["lead-tasks", id],
    enabled: !!lead && !leadQuery.isError,
    queryFn: async () =>
      (
        await supabase
          .from("tasks")
          .select("*")
          .eq("lead_id", id)
          .order("due_at", { ascending: true, nullsFirst: false })
      ).data ?? [],
  });

  const { data: lossReasons = [] } = useQuery({
    queryKey: ["loss-reasons"],
    enabled: !!lead && !leadQuery.isError,
    queryFn: async () =>
      (await supabase.from("loss_reasons").select("*").eq("active", true).order("label")).data ??
      [],
  });

  // ---- Pré-análise (memoizada) ----
  const checklist = useMemo(
    () => (lead ? smartChecklist(requirements, lead) : []),
    [requirements, lead],
  );
  const uploadedNames = useMemo(() => groups.map((g) => g.doc_name), [groups]);
  const analysis = useMemo(
    () =>
      lead
        ? computePreAnalysis(
            lead,
            checklist.map((c) => c.doc_name),
            uploadedNames,
          )
        : null,
    [lead, checklist, uploadedNames],
  );
  const bankMatches = useMemo(
    () => (lead && analysis ? matchBanks(banks, lead, analysis.ltv) : []),
    [banks, lead, analysis],
  );

  // ---- Upload helpers ----
  const sanitize = (n: string) => n.replace(/[^\w.\-]+/g, "_");
  async function uploadFile(file: File, docName: string) {
    const path = `${id}/${Date.now()}-${sanitize(file.name)}`;
    const { error: upErr } = await supabase.storage
      .from("lead-documents")
      .upload(path, file, { cacheControl: "0", upsert: false });
    if (upErr) {
      toast.error(upErr.message);
      return null;
    }
    const { data: versionId, error: registrationError } = await supabase.rpc(
      "register_lead_document_version",
      {
        _lead_id: id,
        _doc_name: docName,
        _file_path: path,
        _original_filename: file.name,
        _size_bytes: file.size,
        _mime_type: file.type || undefined,
      },
    );
    if (registrationError) {
      toast.error("Não foi possível confirmar o registro do arquivo");
      return null;
    }
    return versionId;
  }

  const handleNewUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files?.length) return;
    setUploading(true);
    try {
      let count = 0;
      for (const file of Array.from(files)) {
        const r = await uploadFile(file, file.name);
        if (r) count++;
      }
      if (count) toast.success(`${count} documento(s) enviado(s)`);
      qc.invalidateQueries({ queryKey: ["lead-doc-versions", id] });
    } finally {
      setUploading(false);
      if (newFileInputRef.current) newFileInputRef.current.value = "";
    }
  };

  const uploadForRequiredDoc = (docName: string) => {
    setReplacingDocName(docName);
    setTimeout(() => replaceInputRef.current?.click(), 0);
  };

  const handleReplaceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const docName = replacingDocName;
    if (!file || !docName) return;
    setUploading(true);
    try {
      const r = await uploadFile(file, docName);
      if (r) {
        toast.success(`Enviado: ${docName}`);
        qc.invalidateQueries({ queryKey: ["lead-doc-versions", id] });
      }
    } finally {
      setUploading(false);
      setReplacingDocName(null);
      if (replaceInputRef.current) replaceInputRef.current.value = "";
    }
  };

  async function downloadLeadFile(version: DocVersion) {
    if (version.file_path.startsWith("leads/")) {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return null;
      const response = await fetch(
        `/api/lead-documents/download?id=${encodeURIComponent(version.id)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      return response.ok ? response.blob() : null;
    }
    const { data, error } = await supabase.storage
      .from("lead-documents")
      .download(version.file_path);
    return error ? null : data;
  }

  const handleDownload = async (v: DocVersion) => {
    const data = await downloadLeadFile(v);
    if (!data) return toast.error("Não foi possível baixar o documento");
    const url = URL.createObjectURL(data);
    const link = document.createElement("a");
    link.href = url;
    link.download = v.original_filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };

  // Baixa um conjunto de documentos como ZIP organizado por seção (ou da seção informada)
  const downloadZip = async (
    items: DocGroup[],
    opts: { key: string; zipName: string; flat?: boolean },
  ) => {
    if (!items.length) return toast.info("Nenhum documento para baixar");
    setDownloadingZip(opts.key);
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      let ok = 0;
      for (const g of items) {
        const v = g.current;
        const blob = await downloadLeadFile(v);
        if (!blob) continue;
        const ext = v.original_filename.includes(".")
          ? v.original_filename.split(".").pop()
          : "bin";
        const safeName = g.doc_name.replace(/[^\w\-\sÀ-ÿ]+/g, "_").trim();
        if (opts.flat) {
          zip.file(`${safeName}.${ext}`, blob);
        } else {
          const section = sectionFor(g.doc_name);
          const folderName = sectionLabel(section, lead);
          zip.folder(folderName)!.file(`${safeName}.${ext}`, blob);
        }
        ok++;
      }
      if (!ok) return toast.error("Não foi possível baixar os arquivos");
      const content = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(content);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${opts.zipName}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`${ok} documento(s) baixado(s)`);
    } catch (e: any) {
      toast.error(e?.message ?? "Erro ao gerar ZIP");
    } finally {
      setDownloadingZip(null);
    }
  };

  const handleDownloadAll = () => {
    const clientSlug = slugify(lead?.client_name ?? "lead");
    return downloadZip(groups, { key: "__all__", zipName: `documentos_${clientSlug}` });
  };

  const handleDownloadSection = (section: Section) => {
    const items = groups.filter((g) => sectionFor(g.doc_name) === section);
    const clientSlug = slugify(lead?.client_name ?? "lead");
    const sectionSlug = slugify(sectionLabel(section, lead));
    return downloadZip(items, {
      key: section,
      zipName: `${clientSlug}_${sectionSlug}`,
      flat: true,
    });
  };

  const handleDeleteGroup = async (group: DocGroup) => {
    const all = [group.current, ...group.history];
    if (all.some((version) => version.file_path.startsWith("leads/"))) {
      if (!confirm(`Arquivar "${group.doc_name}" e preservar os arquivos históricos?`)) return;
      try {
        await partnerRpc("archive_legacy_lead_document", { p_lead: id, p_name: group.doc_name });
        toast.success("Documento arquivado");
        await qc.invalidateQueries({ queryKey: ["lead-doc-versions", id] });
      } catch (error) {
        if (error instanceof Error && error.message === "42501") setNeedsArchiveMfa(true);
        else toast.error("Não foi possível arquivar o documento.");
      }
      return;
    }
    if (!confirm(`Remover "${group.doc_name}" e TODAS as versões?`)) return;
    const { error: storageError } = await supabase.storage
      .from("lead-documents")
      .remove(all.map((v) => v.file_path));
    if (storageError) return toast.error("Não foi possível remover os arquivos");
    const { error } = await supabase
      .from("document_versions")
      .delete()
      .in(
        "id",
        all.map((v) => v.id),
      );
    if (error) return toast.error(error.message);
    toast.success("Documento removido");
    qc.invalidateQueries({ queryKey: ["lead-doc-versions", id] });
  };

  // Salva pré-análise no lead
  async function persistAnalysis() {
    if (!analysis) return;
    const { error } = await supabase
      .from("leads")
      .update({
        ltv: analysis.ltv,
        max_releasable: analysis.maxReleasable,
        internal_score: analysis.score,
        pre_analysis_status: analysis.status,
        docs_completion_percent: analysis.docsCompletionPercent,
      })
      .eq("id", id);
    if (error) toast.error(error.message);
    else {
      toast.success("Pré-análise salva no lead");
      qc.invalidateQueries({ queryKey: ["lead-detail", id] });
    }
  }

  // Gera defesa comercial via IA
  async function generateDefense(bankId?: string) {
    if (!lead) return;
    setGeneratingDefense(true);
    try {
      const payload = { lead_id: lead.id, ...(bankId ? { bank_id: bankId } : {}) };
      const { data, error } = await supabase.functions.invoke("commercial-defense", {
        body: payload,
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      const defense = data?.defense;
      if (typeof defense !== "string") throw new Error("Defesa indisponível");
      const { error: saveError } = await supabase
        .from("leads")
        .update({
          commercial_defense: defense,
          commercial_defense_generated_at: new Date().toISOString(),
        })
        .eq("id", id);
      if (saveError) throw saveError;
      toast.success("Defesa comercial gerada");
      qc.invalidateQueries({ queryKey: ["lead-detail", id] });
    } catch (e: any) {
      toast.error(e.message || "Erro ao gerar defesa");
    } finally {
      setGeneratingDefense(false);
    }
  }

  if (leadQuery.isPending || leadQuery.isError) {
    return (
      <PageContainer>
        <PageHeader title="Ficha do lead" />
        <QueryFeedback error={leadQuery.error} onRetry={() => void leadQuery.refetch()} />
      </PageContainer>
    );
  }
  if (!lead) {
    return (
      <PageContainer>
        <div className="text-center py-20 text-muted-foreground">
          Cliente indisponível ou fora do seu escopo de acesso.
          <div className="mt-4">
            <Button variant="outline" asChild>
              <Link to="/leads">Voltar</Link>
            </Button>
          </div>
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title={lead.client_name}
        focusTitle
        description={`${lead.client_type} · ${lead.city ?? "—"}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link to="/client-preview/$id" params={{ id }}>
                Prévia do portal
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/leads">
                <ArrowLeft className="mr-2 h-4 w-4" /> Voltar
              </Link>
            </Button>
          </div>
        }
      />

      <input
        ref={newFileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleNewUpload}
      />
      <input ref={replaceInputRef} type="file" className="hidden" onChange={handleReplaceUpload} />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="overview">Visão geral</TabsTrigger>
          <TabsTrigger value="analysis">Pré-análise</TabsTrigger>
          <TabsTrigger value="checklist">Checklist & Documentos</TabsTrigger>
          <TabsTrigger value="banks">Match de Bancos</TabsTrigger>
          {role === "admin" && (
            <TabsTrigger value="bank-integration">Integração bancária</TabsTrigger>
          )}
          <TabsTrigger value="defense">Defesa Comercial</TabsTrigger>
          <TabsTrigger value="contacts">Contatos</TabsTrigger>
          <TabsTrigger value="tasks">Tarefas</TabsTrigger>
          <TabsTrigger value="simulation">Simulação</TabsTrigger>
          <TabsTrigger value="history">Histórico</TabsTrigger>
        </TabsList>

        {/* === VISÃO GERAL === */}
        {role === "admin" && (
          <TabsContent value="bank-integration">
            <LeadBanking
              key={id}
              lead={id}
              summary={{
                name: lead.client_name,
                amount: lead.desired_credit,
                collateral: lead.property_type,
                modality: lead.operation_type?.replaceAll("_", " "),
              }}
              openDocuments={() => setTab("checklist")}
              documents={groups.map((group) => ({ id: group.current.id, name: group.doc_name }))}
            />
          </TabsContent>
        )}
        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card className="p-5 border-border/60 shadow-card">
              <h3 className="font-semibold mb-4 flex items-center gap-2">
                <User className="h-4 w-4 text-primary" />
                Cliente
              </h3>
              <dl className="space-y-3 text-sm">
                <Field icon={Mail} label="E-mail" value={lead.email} />
                <Field icon={Phone} label="Telefone" value={lead.phone} />
                <Field icon={MapPin} label="Cidade" value={lead.city} />
                <Field icon={Building2} label="Imóvel" value={lead.property_type} />
              </dl>
            </Card>
            <Card className="p-5 border-border/60 shadow-card">
              <h3 className="font-semibold mb-4">Operação</h3>
              <dl className="space-y-3 text-sm">
                <Row label="Valor do imóvel" value={fmtBRL(lead.property_value)} />
                <Row label="Crédito desejado" value={fmtBRL(lead.desired_credit)} highlight />
                <Row label="Renda mensal" value={fmtBRL(lead.monthly_income)} />
                <Row label="Banco alvo" value={(lead as any).banks?.name ?? "—"} />
                <Row label="Produto" value={(lead as any).products?.name ?? "—"} />
                <Row label="Corretor" value={(lead as any).brokers?.full_name ?? "—"} />
                <div className="pt-2 border-t flex items-center justify-between">
                  <dt className="text-muted-foreground">Status</dt>
                  <dd>
                    <StatusBadge status={lead.status} />
                  </dd>
                </div>
              </dl>
            </Card>
            <ExtendedFields
              lead={lead}
              onSaved={() => qc.invalidateQueries({ queryKey: ["lead-detail", id] })}
              lossReasons={lossReasons as any[]}
            />
          </div>
          <LeadOperationDetails
            lead={lead}
            onSaved={() => qc.invalidateQueries({ queryKey: ["lead-detail", id] })}
          />
          {lead.internal_notes && (
            <Card className="p-5 border-border/60 shadow-card">
              <h3 className="font-semibold mb-2">Notas internas</h3>
              <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                {lead.internal_notes}
              </p>
            </Card>
          )}
        </TabsContent>

        {/* === PRÉ-ANÁLISE === */}
        <TabsContent value="analysis">
          {analysis && (
            <Card className="p-6 border-border/60 shadow-card">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-bold flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-primary" />
                  Pré-análise automática
                </h3>
                <Button
                  onClick={persistAnalysis}
                  className="gradient-primary text-primary-foreground"
                >
                  <Save className="h-4 w-4 mr-2" />
                  Salvar pré-análise
                </Button>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                <Metric
                  label="LTV"
                  value={analysis.ltv != null ? `${analysis.ltv}%` : "—"}
                  hint={analysis.ltv != null && analysis.ltv > 60 ? "Acima do ideal" : "OK"}
                  good={analysis.ltv != null && analysis.ltv <= 60}
                />
                <Metric
                  label="Valor máx liberável"
                  value={fmtBRL(analysis.maxReleasable)}
                  hint="60% do imóvel"
                />
                <Metric
                  label="Documentação"
                  value={`${analysis.docsCompletionPercent}%`}
                  good={analysis.docsCompletionPercent >= 80}
                />
                <Metric
                  label="Score interno"
                  value={`${analysis.score}/100`}
                  good={analysis.score >= 70}
                  hint={analysis.status}
                />
              </div>
              <div
                className="flex items-center gap-3 p-4 rounded-lg border-2"
                style={{
                  borderColor:
                    analysis.status === "aprovavel"
                      ? "rgb(34 197 94 / 0.5)"
                      : analysis.status === "atencao"
                        ? "rgb(245 158 11 / 0.5)"
                        : "rgb(239 68 68 / 0.5)",
                  background:
                    analysis.status === "aprovavel"
                      ? "rgb(34 197 94 / 0.05)"
                      : analysis.status === "atencao"
                        ? "rgb(245 158 11 / 0.05)"
                        : "rgb(239 68 68 / 0.05)",
                }}
              >
                {analysis.status === "aprovavel" ? (
                  <CheckCircle2 className="h-6 w-6 text-green-600" />
                ) : analysis.status === "atencao" ? (
                  <Sparkles className="h-6 w-6 text-amber-600" />
                ) : (
                  <XCircle className="h-6 w-6 text-destructive" />
                )}
                <div>
                  <div className="font-bold uppercase">
                    {analysis.status === "aprovavel"
                      ? "Operação Aprovável"
                      : analysis.status === "atencao"
                        ? "Requer Atenção"
                        : "Inviável"}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    Imóvel {analysis.propertyEligible ? "elegível" : "pode não ser aceito"}
                  </div>
                </div>
              </div>
              {analysis.reasons.length > 0 && (
                <div className="mt-4">
                  <div className="text-sm font-semibold mb-2">Pontos de atenção:</div>
                  <ul className="text-sm space-y-1">
                    {analysis.reasons.map((r, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-amber-600">•</span>
                        {r}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          )}
        </TabsContent>

        {/* === CHECKLIST + DOCUMENTOS === */}
        <TabsContent value="checklist" className="space-y-4">
          {role === "admin" && <NextcloudLeadFolder lead={id} />}
          {needsArchiveMfa && (
            <div className="space-y-2">
              <p role="status">Confirme a autenticação multifator para arquivar o documento.</p>
              <AdminStepUp
                onVerified={() => {
                  setNeedsArchiveMfa(false);
                  toast.success("Autenticação confirmada. Selecione o documento para arquivar.");
                }}
              />
            </div>
          )}
          <Card className="p-5 border-border/60 shadow-card">
            <div className="flex items-center justify-between mb-4 gap-2 flex-wrap">
              <h3 className="font-semibold">
                Checklist Inteligente ({checklist.length} docs exigidos · {groups.length} enviados)
              </h3>
              <div className="flex items-center gap-2 flex-wrap">
                {canBulkDownload && groups.length > 0 && (
                  <Button
                    onClick={handleDownloadAll}
                    disabled={!!downloadingZip || !!docsError || docsLoading}
                    variant="outline"
                    className="border-primary/30"
                  >
                    {downloadingZip === "__all__" ? (
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4 mr-2" />
                    )}
                    Baixar todos (ZIP)
                  </Button>
                )}
                <Button
                  onClick={() => newFileInputRef.current?.click()}
                  disabled={uploading}
                  className="gradient-primary text-primary-foreground shadow-elegant"
                >
                  {uploading ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4 mr-2" />
                  )}
                  Anexar documento livre
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground mb-4">
              Lista calculada automaticamente conforme tipo de cliente, estado civil, situação do
              imóvel e tipo de operação. Organizada por seção.
            </p>
            <div className="space-y-5">
              {SECTIONS.map((section) => {
                const items = checklist.filter((r) => sectionFor(r.doc_name) === section);
                const uploadedInSection = groups.filter((g) => sectionFor(g.doc_name) === section);
                // Documentos extras enviados nesta seção que não constam na checklist
                const extras = uploadedInSection.filter(
                  (g) =>
                    !items.some(
                      (req) =>
                        g.doc_name.toLowerCase().includes(req.doc_name.toLowerCase()) ||
                        req.doc_name.toLowerCase().includes(g.doc_name.toLowerCase()),
                    ),
                );
                if (!items.length && !extras.length) return null;
                return (
                  <div key={section}>
                    <div className="flex items-center gap-2 mb-2 flex-wrap">
                      <span
                        className={cn(
                          "text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border",
                          SECTION_STYLE[section],
                        )}
                      >
                        {section}
                      </span>
                      <span className="text-sm font-medium text-foreground">
                        {sectionLabel(section, lead)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        · {items.length} {items.length === 1 ? "documento" : "documentos"}
                        {extras.length > 0 &&
                          ` + ${extras.length} extra${extras.length > 1 ? "s" : ""}`}
                      </span>
                      {uploadedInSection.length > 0 && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="ml-auto h-7 text-xs text-primary hover:bg-primary/10"
                          onClick={() => handleDownloadSection(section)}
                          disabled={!!downloadingZip || !!docsError || docsLoading}
                          title={`Baixar ${uploadedInSection.length} documento(s) enviado(s) de ${sectionLabel(section, lead)}`}
                        >
                          {downloadingZip === section ? (
                            <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5 mr-1" />
                          )}
                          Baixar esta seção ({uploadedInSection.length})
                        </Button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {items.map((req) => {
                        const matched = groups.find(
                          (g) =>
                            g.doc_name.toLowerCase().includes(req.doc_name.toLowerCase()) ||
                            req.doc_name.toLowerCase().includes(g.doc_name.toLowerCase()),
                        );
                        const has = !!matched;
                        const isOpen = matched ? expanded.has(matched.doc_name) : false;
                        const hasHistory = matched ? matched.history.length > 0 : false;
                        return (
                          <div
                            key={req.doc_name}
                            className={cn(
                              "rounded-lg border",
                              has
                                ? "bg-green-500/5 border-green-500/20"
                                : "bg-amber-500/5 border-amber-500/20",
                            )}
                          >
                            <div className="flex items-center gap-3 p-3">
                              {has ? (
                                <CheckCircle2 className="h-5 w-5 text-green-600 flex-shrink-0" />
                              ) : (
                                <XCircle className="h-5 w-5 text-amber-600 flex-shrink-0" />
                              )}
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-medium text-sm">{req.doc_name}</span>
                                  {matched && (
                                    <>
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                                        v{matched.current.version}
                                      </span>
                                      {hasHistory && (
                                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-gold/15 text-gold-text">
                                          {matched.history.length + 1} versões
                                        </span>
                                      )}
                                    </>
                                  )}
                                </div>
                                {matched ? (
                                  <div className="text-xs text-muted-foreground truncate">
                                    {matched.current.original_filename} ·{" "}
                                    {fmtDate(matched.current.created_at)}
                                  </div>
                                ) : req.description ? (
                                  <div className="text-xs text-muted-foreground">
                                    {req.description}
                                  </div>
                                ) : null}
                              </div>
                              {has && matched ? (
                                <>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => handleDownload(matched.current)}
                                    title="Baixar"
                                    aria-label="Baixar documento"
                                  >
                                    <Download className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      setReplacingDocName(matched.doc_name);
                                      setTimeout(() => replaceInputRef.current?.click(), 0);
                                    }}
                                    title="Substituir / nova versão"
                                    aria-label="Enviar nova versão"
                                  >
                                    <RefreshCw className="h-4 w-4" />
                                  </Button>
                                  {hasHistory && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() =>
                                        setExpanded((s) => {
                                          const ns = new Set(s);
                                          ns.has(matched.doc_name)
                                            ? ns.delete(matched.doc_name)
                                            : ns.add(matched.doc_name);
                                          return ns;
                                        })
                                      }
                                      title="Histórico de versões"
                                      aria-label="Histórico de versões"
                                    >
                                      {isOpen ? (
                                        <ChevronDown className="h-4 w-4" />
                                      ) : (
                                        <ChevronRight className="h-4 w-4" />
                                      )}
                                    </Button>
                                  )}
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => handleDeleteGroup(matched)}
                                    className="text-destructive"
                                    title="Excluir"
                                    aria-label="Excluir documento"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => uploadForRequiredDoc(req.doc_name)}
                                >
                                  <Upload className="h-3.5 w-3.5 mr-1" />
                                  Anexar
                                </Button>
                              )}
                            </div>
                            {matched && isOpen && hasHistory && (
                              <div className="bg-secondary/30 border-t px-3 py-2">
                                <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground mb-2">
                                  <History className="h-3 w-3" />
                                  Versões anteriores
                                </div>
                                {matched.history.map((v) => (
                                  <div
                                    key={v.id}
                                    className="flex items-center gap-3 py-1.5 text-xs"
                                  >
                                    <span className="font-bold w-8">v{v.version}</span>
                                    <span className="flex-1 truncate text-muted-foreground">
                                      {v.original_filename}
                                    </span>
                                    <span className="text-muted-foreground">
                                      {fmtDate(v.created_at)}
                                    </span>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-6 w-6 p-0"
                                      onClick={() => handleDownload(v)}
                                      aria-label={`Baixar versão ${v.version}`}
                                    >
                                      <Download className="h-3 w-3" />
                                    </Button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {extras.map((g) => {
                        const isOpen = expanded.has(g.doc_name);
                        const hasHistory = g.history.length > 0;
                        return (
                          <div
                            key={g.doc_name}
                            className="rounded-lg border bg-primary/5 border-primary/20"
                          >
                            <div className="flex items-center gap-3 p-3">
                              <FileText className="h-5 w-5 text-primary flex-shrink-0" />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-medium text-sm">{g.doc_name}</span>
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                                    v{g.current.version}
                                  </span>
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                                    extra
                                  </span>
                                  {hasHistory && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-gold/15 text-gold-text">
                                      {g.history.length + 1} versões
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-muted-foreground truncate">
                                  {g.current.original_filename} · {fmtDate(g.current.created_at)}
                                </div>
                              </div>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleDownload(g.current)}
                                title="Baixar"
                                aria-label="Baixar documento"
                              >
                                <Download className="h-4 w-4" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setReplacingDocName(g.doc_name);
                                  setTimeout(() => replaceInputRef.current?.click(), 0);
                                }}
                                title="Substituir / nova versão"
                                aria-label="Enviar nova versão"
                              >
                                <RefreshCw className="h-4 w-4" />
                              </Button>
                              {hasHistory && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    setExpanded((s) => {
                                      const ns = new Set(s);
                                      ns.has(g.doc_name)
                                        ? ns.delete(g.doc_name)
                                        : ns.add(g.doc_name);
                                      return ns;
                                    })
                                  }
                                  title="Histórico de versões"
                                  aria-label="Histórico de versões"
                                >
                                  {isOpen ? (
                                    <ChevronDown className="h-4 w-4" />
                                  ) : (
                                    <ChevronRight className="h-4 w-4" />
                                  )}
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleDeleteGroup(g)}
                                className="text-destructive"
                                title="Excluir"
                                aria-label="Excluir documento"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                            {isOpen && hasHistory && (
                              <div className="bg-secondary/30 border-t px-3 py-2">
                                <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground mb-2">
                                  <History className="h-3 w-3" />
                                  Versões anteriores
                                </div>
                                {g.history.map((v) => (
                                  <div
                                    key={v.id}
                                    className="flex items-center gap-3 py-1.5 text-xs"
                                  >
                                    <span className="font-bold w-8">v{v.version}</span>
                                    <span className="flex-1 truncate text-muted-foreground">
                                      {v.original_filename}
                                    </span>
                                    <span className="text-muted-foreground">
                                      {fmtDate(v.created_at)}
                                    </span>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-6 w-6 p-0"
                                      onClick={() => handleDownload(v)}
                                      aria-label={`Baixar versão ${v.version}`}
                                    >
                                      <Download className="h-3 w-3" />
                                    </Button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {(docsLoading || docsError) && (
                <QueryFeedback error={docsError} onRetry={() => void reloadDocs()} />
              )}
            </div>
          </Card>
        </TabsContent>

        {/* === BANCOS === */}
        <TabsContent value="banks">
          <Card className="p-5 border-border/60 shadow-card">
            <h3 className="font-semibold mb-2">Ranking de Compatibilidade</h3>
            <p className="text-xs text-muted-foreground mb-4">
              Cada banco analisado contra os critérios cadastrados
            </p>
            {bankMatches.length === 0 && (
              <div className="text-sm text-muted-foreground py-8 text-center">
                Cadastre bancos com critérios em "Bancos Parceiros"
              </div>
            )}
            <div className="space-y-3">
              {bankMatches.map((m) => (
                <div key={m.bank.id} className="p-4 rounded-lg border border-border/60">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold">
                        {m.bank.name[0]}
                      </div>
                      <div>
                        <div className="font-bold">{m.bank.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {m.passed.length} aprovados · {m.failed.length} reprovados
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div
                        className={cn(
                          "text-2xl font-bold",
                          m.score >= 80
                            ? "text-green-600"
                            : m.score >= 50
                              ? "text-amber-600"
                              : "text-destructive",
                        )}
                      >
                        {m.score}%
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-1"
                        onClick={() => generateDefense(m.bank.id)}
                        disabled={generatingDefense}
                      >
                        <Sparkles className="h-3 w-3 mr-1" />
                        Defesa para este
                      </Button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      {m.passed.map((p, i) => (
                        <div key={i} className="flex items-center gap-1.5 text-green-700">
                          <CheckCircle2 className="h-3 w-3" />
                          {p}
                        </div>
                      ))}
                    </div>
                    <div>
                      {m.failed.map((p, i) => (
                        <div key={i} className="flex items-center gap-1.5 text-destructive">
                          <XCircle className="h-3 w-3" />
                          {p}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </TabsContent>

        {/* === DEFESA COMERCIAL === */}
        <TabsContent value="defense">
          <Card className="p-6 border-border/60 shadow-card">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-xl font-bold flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-gold-text" />
                  Defesa Comercial
                </h3>
                <p className="text-xs text-muted-foreground mt-1">
                  Gerada por IA com base nos dados da operação
                </p>
              </div>
              <Button
                onClick={() => generateDefense()}
                disabled={generatingDefense}
                className="gradient-gold text-gold-foreground shadow-gold"
              >
                {generatingDefense ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4 mr-2" />
                )}
                {lead.commercial_defense ? "Regerar" : "Gerar Defesa"}
              </Button>
            </div>
            {lead.commercial_defense ? (
              <>
                <div className="text-xs text-muted-foreground mb-2">
                  Gerada em {fmtDate(lead.commercial_defense_generated_at)}
                </div>
                <div className="bg-secondary/30 p-5 rounded-lg whitespace-pre-wrap text-sm leading-relaxed">
                  {lead.commercial_defense}
                </div>
                <div className="mt-3 flex justify-end">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      navigator.clipboard.writeText(lead.commercial_defense ?? "");
                      toast.success("Copiado");
                    }}
                  >
                    Copiar
                  </Button>
                </div>
              </>
            ) : (
              <div className="border-2 border-dashed rounded-lg py-12 text-center text-sm text-muted-foreground">
                Nenhuma defesa gerada ainda. Clique em "Gerar Defesa" para criar via IA.
              </div>
            )}
          </Card>
        </TabsContent>

        {/* === HISTÓRICO DE CONTATOS === */}
        <TabsContent value="contacts">
          <ContactsTab
            key={id}
            leadId={id}
            logs={contactLogs as any[]}
            userId={user?.id ?? null}
            onChange={() => qc.invalidateQueries({ queryKey: ["contact-logs", id] })}
          />
        </TabsContent>

        {/* === TAREFAS DO LEAD === */}
        <TabsContent value="tasks">
          <Card className="p-5 border-border/60 shadow-card">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold">Tarefas deste cliente ({tasks.length})</h3>
            </div>
            {tasks.length === 0 ? (
              <div className="text-sm text-muted-foreground py-8 text-center">
                Nenhuma tarefa criada para este lead
              </div>
            ) : (
              <div className="space-y-2">
                {tasks.map((t: any) => (
                  <div key={t.id} className="flex items-center gap-3 p-3 rounded-lg border">
                    <div
                      className={cn(
                        "text-[10px] font-bold uppercase px-2 py-1 rounded",
                        t.status === "concluida"
                          ? "bg-green-500/15 text-green-700"
                          : "bg-amber-500/15 text-amber-700",
                      )}
                    >
                      {t.status}
                    </div>
                    <div className="flex-1">
                      <div className="font-medium text-sm">{t.title}</div>
                      {t.due_at && (
                        <div className="text-xs text-muted-foreground">
                          Vence {fmtDate(t.due_at)}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="history">
          <LeadAuditTimeline leadId={id} />
        </TabsContent>

        <TabsContent value="simulation">
          <SimulatorForm
            key={lead.operation_type ?? "home_equity"}
            initialProduct={productForOperation(lead.operation_type)}
            defaults={{
              propertyValue: Number(lead.property_value ?? 0) || undefined,
              creditAmount: Number(lead.desired_credit ?? 0) || undefined,
            }}
          />
        </TabsContent>
      </Tabs>
    </PageContainer>
  );
}

function ContactsTab({
  leadId,
  logs,
  userId,
  onChange,
}: {
  leadId: string;
  logs: Tables<"contact_logs">[];
  userId: string | null;
  onChange: () => void;
}) {
  const [channel, setChannel] = useState("whatsapp");
  const [direction, setDirection] = useState("saida");
  const [summary, setSummary] = useState("");
  const [nextContact, setNextContact] = useState("");

  const locked = useRef(false);
  const intent = useRef<Awaited<ReturnType<typeof contactIntent>> | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [failed, setFailed] = useState(false);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current || !userId || !summary.trim()) return;
    locked.current = true;
    setSubmitting(true);
    setFailed(false);
    const key = `fc.contact-intent.${userId}.${leadId}`;
    try {
      const values = {
        p_lead: leadId,
        p_channel: channel,
        p_direction: direction,
        p_summary: summary.trim(),
        p_next_contact: nextContact ? new Date(nextContact).toISOString() : undefined,
      };
      intent.current = await contactIntent(key, values, intent.current);
      const result = await supabase
        .rpc("record_lead_contact", { ...values, p_intent: intent.current.id })
        .abortSignal(AbortSignal.timeout(15000));
      if (assertQuery(result) !== intent.current.id)
        throw new Error("Confirmação de contato ausente");
      clearContactIntent(key);
      intent.current = null;
      setSummary("");
      setNextContact("");
      toast.success("Contato registrado");
      onChange();
    } catch {
      setFailed(true);
    } finally {
      locked.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="p-5 border-border/60 shadow-card">
        <h3 className="font-semibold mb-4 flex items-center gap-2">
          <MessageCircle className="h-4 w-4 text-primary" />
          Registrar contato
        </h3>
        <form onSubmit={add}>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <Select disabled={submitting} value={channel} onValueChange={setChannel}>
              <SelectTrigger aria-label="Canal do contato">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="whatsapp">WhatsApp</SelectItem>
                <SelectItem value="ligacao">Ligação</SelectItem>
                <SelectItem value="email">E-mail</SelectItem>
                <SelectItem value="presencial">Presencial</SelectItem>
                <SelectItem value="outro">Outro</SelectItem>
              </SelectContent>
            </Select>
            <Select disabled={submitting} value={direction} onValueChange={setDirection}>
              <SelectTrigger aria-label="Direção do contato">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="saida">Saída</SelectItem>
                <SelectItem value="entrada">Entrada</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Label htmlFor="contact-summary">Resumo do contato</Label>
          <Textarea
            id="contact-summary"
            readOnly={submitting}
            required
            placeholder="Resumo do contato..."
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            className="mb-3"
          />
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <Label htmlFor="contact-next" className="text-xs">
                Próximo contato
              </Label>
              <Input
                id="contact-next"
                readOnly={submitting}
                type="datetime-local"
                value={nextContact}
                onChange={(e) => setNextContact(e.target.value)}
              />
            </div>
          </div>
          {failed && (
            <p role="alert" className="mb-3 text-sm text-destructive">
              Não foi possível confirmar o registro. Tente novamente com os mesmos dados para
              retomar o envio.
            </p>
          )}
          <Button
            type="submit"
            disabled={submitting || !summary.trim()}
            className="w-full gradient-primary text-primary-foreground"
          >
            {submitting ? "Registrando…" : "Registrar"}
          </Button>
        </form>
      </Card>

      <Card className="p-5 border-border/60 shadow-card">
        <h3 className="font-semibold mb-4">Histórico ({logs.length})</h3>
        {logs.length === 0 ? (
          <div className="text-sm text-muted-foreground py-8 text-center">
            Nenhum contato registrado
          </div>
        ) : (
          <div className="space-y-3">
            {logs.map((log) => (
              <div key={log.id} className="p-3 rounded-lg border border-border/60">
                <div className="flex items-center gap-2 mb-1 text-xs">
                  <span className="font-bold uppercase px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                    {log.channel}
                  </span>
                  <span className="text-muted-foreground">
                    {log.direction === "entrada" ? "← Entrada" : "→ Saída"}
                  </span>
                  <span className="text-muted-foreground ml-auto">{fmtDate(log.created_at)}</span>
                </div>
                <div className="text-sm whitespace-pre-wrap">{log.summary}</div>
                {log.next_contact_at && (
                  <div className="text-xs text-gold-text mt-2 flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    Próximo: {fmtDate(log.next_contact_at)}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function ExtendedFields({
  lead,
  onSaved,
  lossReasons,
}: {
  lead: any;
  onSaved: () => void;
  lossReasons: any[];
}) {
  const [marital, setMarital] = useState(lead.marital_status ?? "");
  const [paidOff, setPaidOff] = useState<boolean>(lead.property_paid_off ?? true);
  const [purpose, setPurpose] = useState(lead.credit_purpose ?? "");
  const [opType, setOpType] = useState(lead.operation_type ?? "");
  const [lossReasonId, setLossReasonId] = useState(lead.loss_reason_id ?? "");

  async function save() {
    const { error } = await supabase
      .from("leads")
      .update({
        marital_status: marital || null,
        property_paid_off: paidOff,
        credit_purpose: purpose || null,
        operation_type: opType || null,
        loss_reason_id: lossReasonId || null,
      })
      .eq("id", lead.id);
    if (error) return toast.error(error.message);
    toast.success("Dados salvos");
    onSaved();
  }

  return (
    <Card className="p-5 border-border/60 shadow-card">
      <h3 className="font-semibold mb-4">Dados adicionais</h3>
      <div className="space-y-3 text-sm">
        <div>
          <Label className="text-xs">Estado civil</Label>
          <Select value={marital} onValueChange={setMarital}>
            <SelectTrigger aria-label="Estado civil">
              <SelectValue placeholder="—" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="solteiro">Solteiro(a)</SelectItem>
              <SelectItem value="casado">Casado(a)</SelectItem>
              <SelectItem value="uniao_estavel">União estável</SelectItem>
              <SelectItem value="divorciado">Divorciado(a)</SelectItem>
              <SelectItem value="viuvo">Viúvo(a)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">Situação do imóvel</Label>
          <Select
            value={paidOff ? "quitado" : "alienado"}
            onValueChange={(v) => setPaidOff(v === "quitado")}
          >
            <SelectTrigger aria-label="Situação do imóvel">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="quitado">Quitado</SelectItem>
              <SelectItem value="alienado">Alienado / Financiado</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">Tipo de operação</Label>
          <Select value={opType} onValueChange={setOpType}>
            <SelectTrigger aria-label="Tipo de operação">
              <SelectValue placeholder="—" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="cgi">Home Equity (CGI)</SelectItem>
              <SelectItem value="home_equity">Home Equity (registro anterior)</SelectItem>
              <SelectItem value="real_estate_financing">Financiamento Imobiliário</SelectItem>
              <SelectItem value="auto_equity">Auto Equity</SelectItem>
              <SelectItem value="vehicle_financing">Financiamento de Automóvel</SelectItem>
              <SelectItem value="aval">Crédito com Aval</SelectItem>
              <SelectItem value="receivables">Crédito com Garantia de Recebíveis</SelectItem>
              <SelectItem value="refinanciamento">Refinanciamento</SelectItem>
              <SelectItem value="portabilidade">Portabilidade</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">Finalidade do crédito</Label>
          <Input
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            placeholder="Ex: capital de giro, reforma..."
          />
        </div>
        {(lead.status === "perdido" || lead.status === "reprovado") && (
          <div>
            <Label className="text-xs">
              Motivo de {lead.status === "perdido" ? "perda" : "reprovação"}
            </Label>
            <Select value={lossReasonId} onValueChange={setLossReasonId}>
              <SelectTrigger aria-label="Motivo da perda">
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                {lossReasons
                  .filter((r) =>
                    lead.status === "perdido"
                      ? r.category === "perda"
                      : r.category === "reprovacao",
                  )
                  .map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.label}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <Button onClick={save} className="w-full gradient-primary text-primary-foreground">
          <Save className="h-3.5 w-3.5 mr-2" />
          Salvar
        </Button>
      </div>
    </Card>
  );
}

function Field({ icon: Icon, label, value }: { icon: any; label: string; value?: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-muted-foreground">
        <Icon className="size-4" aria-hidden /> {label}
      </dt>
      <dd className="pl-6 text-sm wrap-anywhere">{value || "—"}</dd>
    </div>
  );
}
function Row({
  label,
  value,
  highlight,
}: {
  label: string;
  value: React.ReactNode;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={highlight ? "font-semibold text-primary" : "font-medium"}>{value}</dd>
    </div>
  );
}
function Metric({
  label,
  value,
  hint,
  good,
}: {
  label: string;
  value: string;
  hint?: string;
  good?: boolean;
}) {
  return (
    <div className="p-4 rounded-lg border border-border/60 bg-card">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div
        className={cn(
          "text-2xl font-bold mt-1",
          good === true ? "text-green-600" : good === false ? "text-amber-600" : "text-primary",
        )}
      >
        {value}
      </div>
      {hint && <div className="text-xs text-muted-foreground mt-0.5 capitalize">{hint}</div>}
    </div>
  );
}
