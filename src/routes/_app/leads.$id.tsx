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
  Building2, Loader2,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/leads/$id")({ component: LeadDetail });

type StorageFile = { name: string; id?: string; metadata?: { size?: number; mimetype?: string }; created_at?: string };

function LeadDetail() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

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

  const { data: files = [], isLoading: filesLoading } = useQuery({
    queryKey: ["lead-files", id],
    queryFn: async () => {
      const { data, error } = await supabase.storage.from("lead-documents").list(id, {
        sortBy: { column: "created_at", order: "desc" },
      });
      if (error) {
        toast.error("Erro ao listar documentos");
        return [];
      }
      return (data ?? []) as StorageFile[];
    },
  });

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    try {
      for (const file of Array.from(fileList)) {
        const safeName = `${Date.now()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
        const { error } = await supabase.storage
          .from("lead-documents")
          .upload(`${id}/${safeName}`, file, { cacheControl: "3600", upsert: false });
        if (error) throw error;
      }
      toast.success(`${fileList.length} arquivo(s) enviado(s)`);
      qc.invalidateQueries({ queryKey: ["lead-files", id] });
    } catch (err: any) {
      toast.error(err?.message ?? "Erro ao enviar arquivo");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDownload = async (name: string) => {
    const { data, error } = await supabase.storage
      .from("lead-documents")
      .createSignedUrl(`${id}/${name}`, 60);
    if (error || !data) {
      toast.error("Erro ao gerar link de download");
      return;
    }
    window.open(data.signedUrl, "_blank");
  };

  const handleDelete = async (name: string) => {
    if (!confirm(`Remover "${name}"?`)) return;
    const { error } = await supabase.storage.from("lead-documents").remove([`${id}/${name}`]);
    if (error) {
      toast.error("Erro ao remover");
      return;
    }
    toast.success("Documento removido");
    qc.invalidateQueries({ queryKey: ["lead-files", id] });
  };

  if (isLoading) {
    return <PageContainer><div className="text-center py-20 text-muted-foreground">Carregando cliente...</div></PageContainer>;
  }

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
        actions={
          <Link to="/leads">
            <Button variant="outline"><ArrowLeft className="h-4 w-4 mr-2" /> Voltar</Button>
          </Link>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Coluna esquerda: dados do cliente */}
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
                <span className="text-xs text-muted-foreground">({files.length})</span>
              </div>
              <div>
                <Input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={handleUpload}
                />
                <Button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="gradient-primary text-primary-foreground shadow-elegant"
                >
                  {uploading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Upload className="h-4 w-4 mr-2" />}
                  {uploading ? "Enviando..." : "Anexar"}
                </Button>
              </div>
            </div>

            {filesLoading && <div className="text-sm text-muted-foreground py-8 text-center">Carregando documentos...</div>}

            {!filesLoading && files.length === 0 && (
              <div className="border-2 border-dashed border-border rounded-lg py-12 text-center">
                <FileText className="h-10 w-10 mx-auto text-muted-foreground/50 mb-2" />
                <p className="text-sm text-muted-foreground">Nenhum documento anexado ainda</p>
                <p className="text-xs text-muted-foreground/70 mt-1">Clique em "Anexar" para enviar arquivos</p>
              </div>
            )}

            {!filesLoading && files.length > 0 && (
              <div className="space-y-2">
                {files.map((f) => (
                  <div key={f.name} className="flex items-center gap-3 p-3 rounded-lg border border-border/60 hover:bg-accent/40 transition-colors">
                    <div className="h-10 w-10 rounded-md bg-primary/10 text-primary flex items-center justify-center">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{stripPrefix(f.name)}</div>
                      <div className="text-xs text-muted-foreground">
                        {formatBytes(f.metadata?.size)} · {fmtDate(f.created_at)}
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => handleDownload(f.name)} title="Baixar">
                      <Download className="h-4 w-4" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => handleDelete(f.name)} title="Remover" className="text-destructive hover:text-destructive">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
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

function stripPrefix(name: string) {
  // remove "<timestamp>-" prefix used on upload
  return name.replace(/^\d{10,}-/, "");
}

function formatBytes(bytes?: number) {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
