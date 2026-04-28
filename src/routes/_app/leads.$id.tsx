import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/StatusBadge";
import { fmtBRL, fmtDate } from "@/lib/format";
import {
  ArrowLeft, Upload, Download, Trash2, FileText, User, Phone, Mail, MapPin,
  Building2, Loader2, History, RefreshCw, ChevronDown, ChevronRight,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";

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

type DocGroup = {
  doc_name: string;
  current: DocVersion;
  history: DocVersion[];
};

function LeadDetail() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const { user } = useAuth();
  const newFileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [replacingDocName, setReplacingDocName] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const { data: lead, isLoading } = useQuery({
    queryKey: ["lead-detail", id],
    queryFn: async () => {
      const { data } = await supabase
        .from("leads")
        .select("*, brokers(full_name, email, phone), banks(name), products(name)")
        .eq("id", id)
        .maybeSingle();
      return data;
    },
  });

  const { data: groups = [], isLoading: docsLoading } = useQuery({
    queryKey: ["lead-doc-versions", id],
    queryFn: async (): Promise<DocGroup[]> => {
      const { data, error } = await supabase
        .from("document_versions")
        .select("*")
        .eq("lead_id", id)
        .order("doc_name", { ascending: true })
        .order("version", { ascending: false });
      if (error) {
        toast.error("Erro ao listar documentos");
        return [];
      }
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
        result.push({
          doc_name,
          current,
          history: sorted.filter((v) => v.id !== current.id),
        });
      });
      return result.sort((a, b) => a.doc_name.localeCompare(b.doc_name));
    },
  });

  // ---- helpers ----------------------------------------------------------
  const sanitize = (n: string) => n.replace(/[^\w.\-]+/g, "_");

  async function uploadFile(file: File, docName: string): Promise<DocVersion | null> {
    const safeName = `${Date.now()}-${sanitize(file.name)}`;
    const path = `${id}/${safeName}`;
    const { error: upErr } = await supabase.storage
      .from("lead-documents")
      .upload(path, file, { cacheControl: "3600", upsert: false });
    if (upErr) {
      toast.error(upErr.message);
      return null;
    }

    // Determine next version + mark previous as not current
    const { data: existing } = await supabase
      .from("document_versions")
      .select("version,id")
      .eq("lead_id", id)
      .eq("doc_name", docName)
      .order("version", { ascending: false })
      .limit(1);
    const nextVersion = (existing?.[0]?.version ?? 0) + 1;

    if (nextVersion > 1) {
      await supabase
        .from("document_versions")
        .update({ is_current: false })
        .eq("lead_id", id)
        .eq("doc_name", docName)
        .eq("is_current", true);
    }

    const { data: inserted, error: insErr } = await supabase
      .from("document_versions")
      .insert({
        lead_id: id,
        doc_name: docName,
        file_path: path,
        original_filename: file.name,
        version: nextVersion,
        size_bytes: file.size,
        mime_type: file.type || null,
        is_current: true,
        uploaded_by: user?.id ?? null,
      })
      .select()
      .single();

    if (insErr) {
      // rollback storage
      await supabase.storage.from("lead-documents").remove([path]);
      toast.error(insErr.message);
      return null;
    }
    return inserted as DocVersion;
  }

  // ---- actions ----------------------------------------------------------
  const handleNewUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files?.length) return;
    setUploading(true);
    try {
      let count = 0;
      for (const file of Array.from(files)) {
        // Use original filename (without timestamp) as doc_name for grouping
        const docName = file.name;
        const r = await uploadFile(file, docName);
        if (r) count++;
      }
      if (count) toast.success(`${count} documento(s) enviado(s)`);
      qc.invalidateQueries({ queryKey: ["lead-doc-versions", id] });
    } finally {
      setUploading(false);
      if (newFileInputRef.current) newFileInputRef.current.value = "";
    }
  };

  const handleReplaceClick = (docName: string) => {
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
        toast.success(`Nova versão (v${r.version}) enviada`);
        // auto-expand to show history
        setExpanded((s) => new Set([...s, docName]));
        qc.invalidateQueries({ queryKey: ["lead-doc-versions", id] });
      }
    } finally {
      setUploading(false);
      setReplacingDocName(null);
      if (replaceInputRef.current) replaceInputRef.current.value = "";
    }
  };

  const handleDownload = async (v: DocVersion) => {
    const { data, error } = await supabase.storage
      .from("lead-documents")
      .createSignedUrl(v.file_path, 60, { download: v.original_filename });
    if (error || !data) {
      toast.error("Erro ao gerar link");
      return;
    }
    window.open(data.signedUrl, "_blank");
  };

  const handleDeleteVersion = async (v: DocVersion, isCurrentInGroup: boolean, group: DocGroup) => {
    const msg = isCurrentInGroup && group.history.length > 0
      ? `Remover a versão atual? A versão v${group.history[0].version} se tornará a atual.`
      : `Remover a versão v${v.version} de "${v.doc_name}"?`;
    if (!confirm(msg)) return;

    await supabase.storage.from("lead-documents").remove([v.file_path]);
    const { error } = await supabase.from("document_versions").delete().eq("id", v.id);
    if (error) return toast.error(error.message);

    // Promote previous to current if needed
    if (isCurrentInGroup && group.history.length > 0) {
      await supabase
        .from("document_versions")
        .update({ is_current: true })
        .eq("id", group.history[0].id);
    }
    toast.success("Versão removida");
    qc.invalidateQueries({ queryKey: ["lead-doc-versions", id] });
  };

  const handleDeleteGroup = async (group: DocGroup) => {
    if (!confirm(`Remover "${group.doc_name}" e TODAS as ${group.history.length + 1} versões?`)) return;
    const all = [group.current, ...group.history];
    await supabase.storage.from("lead-documents").remove(all.map((v) => v.file_path));
    const { error } = await supabase
      .from("document_versions")
      .delete()
      .in("id", all.map((v) => v.id));
    if (error) return toast.error(error.message);
    toast.success("Documento removido");
    qc.invalidateQueries({ queryKey: ["lead-doc-versions", id] });
  };

  const toggleExpanded = (docName: string) =>
    setExpanded((s) => {
      const ns = new Set(s);
      ns.has(docName) ? ns.delete(docName) : ns.add(docName);
      return ns;
    });

  // ---- render ----------------------------------------------------------
  if (isLoading) return <PageContainer><div className="text-center py-20 text-muted-foreground">Carregando cliente...</div></PageContainer>;
  if (!lead) {
    return (
      <PageContainer>
        <div className="text-center py-20 text-muted-foreground">
          Cliente não encontrado.
          <div className="mt-4"><Link to="/leads"><Button variant="outline">Voltar</Button></Link></div>
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title={lead.client_name}
        description={`${lead.client_type} · ${lead.city ?? "—"}`}
        actions={<Link to="/leads"><Button variant="outline"><ArrowLeft className="h-4 w-4 mr-2" /> Voltar</Button></Link>}
      />

      {/* Hidden inputs */}
      <input ref={newFileInputRef} type="file" multiple className="hidden" onChange={handleNewUpload} />
      <input ref={replaceInputRef} type="file" className="hidden" onChange={handleReplaceUpload} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Coluna esquerda */}
        <div className="lg:col-span-1 space-y-4">
          <Card className="p-5 border-border/60 shadow-card">
            <div className="flex items-center gap-2 mb-4">
              <User className="h-4 w-4 text-primary" />
              <h3 className="font-semibold">Dados do Cliente</h3>
            </div>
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
              <Row label="Banco" value={(lead as any).banks?.name ?? "—"} />
              <Row label="Produto" value={(lead as any).products?.name ?? "—"} />
              <Row label="Corretor" value={(lead as any).brokers?.full_name ?? "—"} />
              <div className="pt-2 border-t flex items-center justify-between">
                <span className="text-muted-foreground">Status</span>
                <StatusBadge status={lead.status} />
              </div>
              <Row label="Criado em" value={fmtDate(lead.created_at)} />
            </dl>
          </Card>
        </div>

        {/* Coluna direita: documentos */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="p-5 border-border/60 shadow-card">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                <h3 className="font-semibold">Documentos do Cliente</h3>
                <span className="text-xs text-muted-foreground">({groups.length})</span>
              </div>
              <Button
                onClick={() => newFileInputRef.current?.click()}
                disabled={uploading}
                className="gradient-primary text-primary-foreground shadow-elegant"
              >
                {uploading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Upload className="h-4 w-4 mr-2" />}
                {uploading ? "Enviando..." : "Anexar novo"}
              </Button>
            </div>

            {docsLoading && <div className="text-sm text-muted-foreground py-8 text-center">Carregando...</div>}

            {!docsLoading && groups.length === 0 && (
              <div className="border-2 border-dashed border-border rounded-lg py-12 text-center">
                <FileText className="h-10 w-10 mx-auto text-muted-foreground/50 mb-2" />
                <p className="text-sm text-muted-foreground">Nenhum documento anexado ainda</p>
                <p className="text-xs text-muted-foreground/70 mt-1">Clique em "Anexar novo" para começar</p>
              </div>
            )}

            {!docsLoading && groups.length > 0 && (
              <div className="space-y-2">
                {groups.map((g) => {
                  const isOpen = expanded.has(g.doc_name);
                  const hasHistory = g.history.length > 0;
                  return (
                    <div key={g.doc_name} className="rounded-lg border border-border/60 overflow-hidden">
                      {/* Versão atual */}
                      <div className="flex items-center gap-3 p-3 hover:bg-accent/40 transition-colors">
                        <div className="h-10 w-10 rounded-md bg-primary/10 text-primary flex items-center justify-center">
                          <FileText className="h-5 w-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium truncate">{g.doc_name}</span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                              v{g.current.version}
                            </span>
                            {hasHistory && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-gold/15 text-gold">
                                {g.history.length + 1} versões
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {formatBytes(g.current.size_bytes)} · {fmtDate(g.current.created_at)}
                          </div>
                        </div>
                        <Button size="sm" variant="ghost" onClick={() => handleDownload(g.current)} title="Baixar versão atual">
                          <Download className="h-4 w-4" />
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => handleReplaceClick(g.doc_name)} title="Substituir (envia nova versão)">
                          <RefreshCw className="h-4 w-4" />
                        </Button>
                        {hasHistory && (
                          <Button size="sm" variant="ghost" onClick={() => toggleExpanded(g.doc_name)} title="Ver histórico">
                            {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                          </Button>
                        )}
                        <Button
                          size="sm" variant="ghost"
                          onClick={() => handleDeleteGroup(g)}
                          title="Remover documento e todas as versões"
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>

                      {/* Histórico de versões */}
                      {isOpen && hasHistory && (
                        <div className="bg-secondary/30 border-t px-3 py-2">
                          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                            <History className="h-3 w-3" /> Histórico de versões
                          </div>
                          <div className="space-y-1">
                            {g.history.map((v) => (
                              <div key={v.id} className="flex items-center gap-3 py-2 px-2 rounded hover:bg-background/60 transition-colors">
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-muted text-muted-foreground w-10 text-center">
                                  v{v.version}
                                </span>
                                <div className="flex-1 min-w-0 text-xs">
                                  <div className="truncate text-muted-foreground">{v.original_filename}</div>
                                  <div className="text-[10px] text-muted-foreground/70">
                                    {formatBytes(v.size_bytes)} · {fmtDate(v.created_at)}
                                  </div>
                                </div>
                                <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => handleDownload(v)} title="Baixar esta versão">
                                  <Download className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                                  onClick={() => handleDeleteVersion(v, false, g)}
                                  title="Remover esta versão"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {lead.internal_notes && (
            <Card className="p-5 border-border/60 shadow-card">
              <h3 className="font-semibold mb-2">Notas internas</h3>
              <p className="text-sm text-muted-foreground whitespace-pre-wrap">{lead.internal_notes}</p>
            </Card>
          )}
        </div>
      </div>
    </PageContainer>
  );
}

function Field({ icon: Icon, label, value }: { icon: any; label: string; value?: string | null }) {
  return (
    <div className="flex items-start gap-3">
      <Icon className="h-4 w-4 text-muted-foreground mt-0.5" />
      <div className="flex-1 min-w-0">
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className="text-sm truncate">{value || "—"}</div>
      </div>
    </div>
  );
}

function Row({ label, value, highlight }: { label: string; value: React.ReactNode; highlight?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className={highlight ? "font-semibold text-primary" : "font-medium"}>{value}</span>
    </div>
  );
}

function formatBytes(bytes?: number | null) {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
