import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  BookOpen, Plus, FileText, Link2, FileType, Download, ExternalLink, Trash2, Pencil,
  Upload, Folder, FolderPlus, Search, Copy,
} from "lucide-react";

export const Route = createFileRoute("/_app/support")({ component: SupportPage });

type Topic = {
  id: string; name: string; slug: string; description: string | null;
  icon: string | null; sort_order: number; active: boolean;
};
type Material = {
  id: string; topic_id: string; title: string; description: string | null;
  kind: "file" | "link" | "text"; external_url: string | null;
  file_path: string | null; file_name: string | null; mime_type: string | null;
  size_bytes: number | null; body: string | null;
  sort_order: number; active: boolean; created_at: string;
};

function fmtSize(n: number | null) {
  if (!n) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60);
}

function SupportPage() {
  const { role } = useAuth();
  const isAdmin = role === "admin" || role === "gerente";
  const qc = useQueryClient();
  const [activeTopic, setActiveTopic] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [topicDialog, setTopicDialog] = useState<{ open: boolean; topic?: Topic | null }>({ open: false, topic: null });
  const [materialDialog, setMaterialDialog] = useState<{ open: boolean; material?: Material | null }>({ open: false, material: null });

  const { data: topics = [] } = useQuery({
    queryKey: ["support-topics"],
    queryFn: async () => {
      const { data } = await supabase.from("support_topics").select("*").order("sort_order").order("name");
      return (data ?? []) as Topic[];
    },
  });

  const visibleTopics = useMemo(
    () => (isAdmin ? topics : topics.filter((t) => t.active)),
    [topics, isAdmin],
  );

  // garante uma seleção válida
  const currentTopicId = activeTopic && visibleTopics.some((t) => t.id === activeTopic)
    ? activeTopic
    : (visibleTopics[0]?.id ?? null);

  const { data: materials = [] } = useQuery({
    queryKey: ["support-materials", currentTopicId],
    enabled: !!currentTopicId,
    queryFn: async () => {
      const { data } = await supabase
        .from("support_materials")
        .select("*")
        .eq("topic_id", currentTopicId!)
        .order("sort_order")
        .order("created_at", { ascending: false });
      return (data ?? []) as Material[];
    },
  });

  const visibleMaterials = useMemo(() => {
    const list = isAdmin ? materials : materials.filter((m) => m.active);
    if (!search.trim()) return list;
    const q = search.toLowerCase();
    return list.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        (m.description ?? "").toLowerCase().includes(q) ||
        (m.body ?? "").toLowerCase().includes(q),
    );
  }, [materials, isAdmin, search]);

  const deleteMaterial = useMutation({
    mutationFn: async (m: Material) => {
      if (m.file_path) {
        await supabase.storage.from("support-materials").remove([m.file_path]);
      }
      const { error } = await supabase.from("support_materials").delete().eq("id", m.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Material removido");
      qc.invalidateQueries({ queryKey: ["support-materials", currentTopicId] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const deleteTopic = useMutation({
    mutationFn: async (t: Topic) => {
      const { error } = await supabase.from("support_topics").delete().eq("id", t.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Tópico removido");
      qc.invalidateQueries({ queryKey: ["support-topics"] });
      qc.invalidateQueries({ queryKey: ["support-materials"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <PageContainer>
      <PageHeader
        title="Materiais de Apoio"
        description="Conteúdos organizados por tópico para apoiar a operação dos corretores."
        actions={
          isAdmin && (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setTopicDialog({ open: true, topic: null })}>
                <FolderPlus className="h-4 w-4 mr-1.5" /> Novo tópico
              </Button>
              <Button
                size="sm"
                disabled={!currentTopicId}
                onClick={() => setMaterialDialog({ open: true, material: null })}
                className="bg-gold text-gold-foreground hover:bg-gold/90 shadow-gold"
              >
                <Plus className="h-4 w-4 mr-1.5" /> Novo material
              </Button>
            </div>
          )
        }
      />

      {visibleTopics.length === 0 ? (
        <Card className="p-10 text-center text-muted-foreground border-dashed">
          <BookOpen className="h-10 w-10 mx-auto mb-3 opacity-50" />
          <p>Nenhum tópico cadastrado{isAdmin ? " ainda. Crie o primeiro tópico para começar." : "."}</p>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Abas de tópicos no topo */}
          <div className="border-b border-border">
            <div className="flex items-center gap-1 overflow-x-auto pb-px -mb-px scrollbar-thin">
              {visibleTopics.map((t) => {
                const active = currentTopicId === t.id;
                return (
                  <div key={t.id} className="group relative shrink-0">
                    <button
                      onClick={() => setActiveTopic(t.id)}
                      className={cn(
                        "flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-all whitespace-nowrap",
                        active
                          ? "border-gold text-foreground"
                          : "border-transparent text-muted-foreground hover:text-foreground hover:border-border",
                      )}
                    >
                      <Folder className={cn("h-4 w-4 shrink-0", active ? "text-gold-foreground" : "")} strokeWidth={1.75} />
                      <span>{t.name}</span>
                      {!t.active && <span className="text-[9px] uppercase tracking-wider text-muted-foreground">oculto</span>}
                    </button>
                    {isAdmin && (
                      <div className="absolute right-1 top-1 hidden group-hover:flex items-center gap-0.5 bg-background/90 backdrop-blur rounded-md border border-border shadow-sm">
                        <button
                          title="Editar"
                          onClick={() => setTopicDialog({ open: true, topic: t })}
                          className="p-1 hover:text-foreground text-muted-foreground"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          title="Excluir"
                          onClick={() => {
                            if (confirm(`Excluir tópico "${t.name}" e todos os materiais vinculados?`)) deleteTopic.mutate(t);
                          }}
                          className="p-1 hover:text-destructive text-muted-foreground"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Lista de materiais ocupa toda a largura */}
          <section>
            <div className="flex items-center gap-2 mb-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar material neste tópico..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>

            {visibleMaterials.length === 0 ? (
              <Card className="p-10 text-center text-muted-foreground border-dashed">
                <FileText className="h-10 w-10 mx-auto mb-3 opacity-50" />
                <p>Nenhum material neste tópico{isAdmin ? " ainda." : "."}</p>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {visibleMaterials.map((m) => (
                  <MaterialCard
                    key={m.id}
                    m={m}
                    isAdmin={isAdmin}
                    onEdit={() => setMaterialDialog({ open: true, material: m })}
                    onDelete={() => {
                      if (confirm(`Excluir material "${m.title}"?`)) deleteMaterial.mutate(m);
                    }}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Dialogs */}
      <TopicDialog
        open={topicDialog.open}
        topic={topicDialog.topic ?? null}
        onOpenChange={(o) => setTopicDialog({ open: o, topic: o ? topicDialog.topic : null })}
      />
      <MaterialDialog
        open={materialDialog.open}
        material={materialDialog.material ?? null}
        topicId={currentTopicId}
        topics={visibleTopics}
        onOpenChange={(o) => setMaterialDialog({ open: o, material: o ? materialDialog.material : null })}
      />
    </PageContainer>
  );
}

// =================== Material Card ===================
function MaterialCard({ m, isAdmin, onEdit, onDelete }: { m: Material; isAdmin: boolean; onEdit: () => void; onDelete: () => void }) {
  const Icon = m.kind === "link" ? Link2 : m.kind === "text" ? FileType : FileText;

  async function openFile() {
    if (!m.file_path) return;
    const { data, error } = await supabase.storage.from("support-materials").createSignedUrl(m.file_path, 300);
    if (error || !data) { toast.error("Não foi possível gerar o link"); return; }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  return (
    <Card className="p-5 border-border/60 shadow-card hover:shadow-elegant transition-all flex flex-col">
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="flex items-start gap-3 min-w-0">
          <div className="h-9 w-9 rounded-lg bg-gold/15 border border-gold/30 flex items-center justify-center shrink-0">
            <Icon className="h-4 w-4 text-gold-foreground" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <div className="font-semibold leading-tight truncate">{m.title}</div>
            {m.description && <div className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{m.description}</div>}
          </div>
        </div>
        {isAdmin && (
          <div className="flex items-center gap-0.5 shrink-0">
            <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={onEdit} title="Editar">
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button size="sm" variant="ghost" className="h-7 w-7 p-0 hover:text-destructive" onClick={onDelete} title="Excluir">
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </div>

      {m.kind === "text" && m.body && (
        <p className="text-sm text-muted-foreground bg-muted/40 p-3 rounded-lg whitespace-pre-wrap mb-3 max-h-40 overflow-y-auto">{m.body}</p>
      )}

      <div className="mt-auto pt-3 flex items-center justify-between gap-2">
        <div className="text-[11px] text-muted-foreground truncate">
          {m.kind === "file" && m.file_name && <>{m.file_name} {m.size_bytes ? `· ${fmtSize(m.size_bytes)}` : ""}</>}
          {m.kind === "link" && m.external_url && <span className="truncate">{m.external_url}</span>}
          {!m.active && <span className="ml-2 text-amber-600">• inativo</span>}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {m.kind === "text" && m.body && (
            <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(m.body!); toast.success("Copiado"); }}>
              <Copy className="h-3.5 w-3.5 mr-1" /> Copiar
            </Button>
          )}
          {m.kind === "file" && m.file_path && (
            <Button size="sm" onClick={openFile} className="bg-foreground text-background hover:bg-foreground/90">
              <Download className="h-3.5 w-3.5 mr-1" /> Abrir
            </Button>
          )}
          {m.kind === "link" && m.external_url && (
            <a href={m.external_url} target="_blank" rel="noopener noreferrer">
              <Button size="sm" className="bg-foreground text-background hover:bg-foreground/90">
                <ExternalLink className="h-3.5 w-3.5 mr-1" /> Abrir
              </Button>
            </a>
          )}
        </div>
      </div>
    </Card>
  );
}

// =================== Topic Dialog ===================
function TopicDialog({ open, topic, onOpenChange }: { open: boolean; topic: Topic | null; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const editing = !!topic;
  const [name, setName] = useState(topic?.name ?? "");
  const [slug, setSlug] = useState(topic?.slug ?? "");
  const [description, setDescription] = useState(topic?.description ?? "");
  const [sortOrder, setSortOrder] = useState<number>(topic?.sort_order ?? 0);
  const [active, setActive] = useState<boolean>(topic?.active ?? true);

  // Sincroniza ao abrir
  useMemo(() => {
    if (open) {
      setName(topic?.name ?? "");
      setSlug(topic?.slug ?? "");
      setDescription(topic?.description ?? "");
      setSortOrder(topic?.sort_order ?? 0);
      setActive(topic?.active ?? true);
    }
  }, [open, topic]);

  const save = useMutation({
    mutationFn: async () => {
      const finalSlug = slug.trim() || slugify(name);
      const payload = {
        name: name.trim(),
        slug: finalSlug,
        description: description.trim() || null,
        sort_order: Number(sortOrder) || 0,
        active,
      };
      if (editing && topic) {
        const { error } = await supabase.from("support_topics").update(payload).eq("id", topic.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("support_topics").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(editing ? "Tópico atualizado" : "Tópico criado");
      qc.invalidateQueries({ queryKey: ["support-topics"] });
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? "Editar tópico" : "Novo tópico"}</DialogTitle>
          <DialogDescription>Organize os materiais por categoria.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Nome *</Label>
            <Input value={name} onChange={(e) => { setName(e.target.value); if (!editing && !slug) setSlug(slugify(e.target.value)); }} />
          </div>
          <div>
            <Label>Slug</Label>
            <Input value={slug} onChange={(e) => setSlug(slugify(e.target.value))} placeholder="ex: apresentacoes" />
          </div>
          <div>
            <Label>Descrição</Label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Ordem</Label>
              <Input type="number" value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value))} />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                Ativo
              </label>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button
            disabled={!name.trim() || save.isPending}
            onClick={() => save.mutate()}
            className="bg-gold text-gold-foreground hover:bg-gold/90"
          >
            {save.isPending ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// =================== Material Dialog ===================
function MaterialDialog({
  open, material, topicId, topics, onOpenChange,
}: {
  open: boolean; material: Material | null; topicId: string | null;
  topics: Topic[]; onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const editing = !!material;
  const { user } = useAuth();
  const [topic, setTopic] = useState<string>(material?.topic_id ?? topicId ?? "");
  const [title, setTitle] = useState(material?.title ?? "");
  const [description, setDescription] = useState(material?.description ?? "");
  const [kind, setKind] = useState<"file" | "link" | "text">(material?.kind ?? "file");
  const [externalUrl, setExternalUrl] = useState(material?.external_url ?? "");
  const [body, setBody] = useState(material?.body ?? "");
  const [active, setActive] = useState<boolean>(material?.active ?? true);
  const [sortOrder, setSortOrder] = useState<number>(material?.sort_order ?? 0);
  const [file, setFile] = useState<File | null>(null);

  useMemo(() => {
    if (open) {
      setTopic(material?.topic_id ?? topicId ?? "");
      setTitle(material?.title ?? "");
      setDescription(material?.description ?? "");
      setKind(material?.kind ?? "file");
      setExternalUrl(material?.external_url ?? "");
      setBody(material?.body ?? "");
      setActive(material?.active ?? true);
      setSortOrder(material?.sort_order ?? 0);
      setFile(null);
    }
  }, [open, material, topicId]);

  const save = useMutation({
    mutationFn: async () => {
      if (!topic) throw new Error("Selecione um tópico");
      if (!title.trim()) throw new Error("Informe o título");
      if (kind === "link" && !externalUrl.trim()) throw new Error("Informe o link externo");
      if (kind === "text" && !body.trim()) throw new Error("Informe o texto");

      let file_path = material?.file_path ?? null;
      let file_name = material?.file_name ?? null;
      let mime_type = material?.mime_type ?? null;
      let size_bytes = material?.size_bytes ?? null;

      if (kind === "file" && file) {
        // Remove anterior se substituiu
        if (material?.file_path) {
          await supabase.storage.from("support-materials").remove([material.file_path]);
        }
        const ext = file.name.split(".").pop() ?? "bin";
        const path = `${topic}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage.from("support-materials").upload(path, file, {
          contentType: file.type || "application/octet-stream",
          upsert: false,
        });
        if (up.error) throw up.error;
        file_path = path;
        file_name = file.name;
        mime_type = file.type || null;
        size_bytes = file.size;
      }

      if (kind !== "file") { file_path = null; file_name = null; mime_type = null; size_bytes = null; }

      const payload = {
        topic_id: topic,
        title: title.trim(),
        description: description.trim() || null,
        kind,
        external_url: kind === "link" ? externalUrl.trim() : null,
        body: kind === "text" ? body : null,
        file_path, file_name, mime_type, size_bytes,
        sort_order: Number(sortOrder) || 0,
        active,
        created_by: user?.id ?? null,
      };

      if (editing && material) {
        const { error } = await supabase.from("support_materials").update(payload).eq("id", material.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("support_materials").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(editing ? "Material atualizado" : "Material criado");
      qc.invalidateQueries({ queryKey: ["support-materials"] });
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Editar material" : "Novo material"}</DialogTitle>
          <DialogDescription>Anexe arquivo, link externo ou texto/template para o tópico selecionado.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          <div>
            <Label>Tópico *</Label>
            <Select value={topic} onValueChange={setTopic}>
              <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
              <SelectContent>
                {topics.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label>Título *</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
          </div>

          <div>
            <Label>Descrição</Label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={500} />
          </div>

          <div>
            <Label>Tipo de material</Label>
            <Tabs value={kind} onValueChange={(v) => setKind(v as any)}>
              <TabsList className="grid grid-cols-3 w-full">
                <TabsTrigger value="file"><FileText className="h-3.5 w-3.5 mr-1.5" /> Arquivo</TabsTrigger>
                <TabsTrigger value="link"><Link2 className="h-3.5 w-3.5 mr-1.5" /> Link</TabsTrigger>
                <TabsTrigger value="text"><FileType className="h-3.5 w-3.5 mr-1.5" /> Texto</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {kind === "file" && (
            <div className="rounded-lg border border-dashed border-border p-4 bg-muted/20">
              <label className="flex items-center gap-3 cursor-pointer">
                <div className="h-10 w-10 rounded-md bg-gold/15 border border-gold/30 flex items-center justify-center">
                  <Upload className="h-4 w-4 text-gold-foreground" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium">{file ? file.name : material?.file_name ?? "Selecionar arquivo"}</div>
                  <div className="text-xs text-muted-foreground">
                    {file ? fmtSize(file.size) : material?.size_bytes ? fmtSize(material.size_bytes) : "PDF, DOCX, imagens, planilhas..."}
                  </div>
                </div>
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
                <Button asChild variant="outline" size="sm" type="button">
                  <span>{file || material?.file_path ? "Trocar" : "Escolher"}</span>
                </Button>
              </label>
            </div>
          )}

          {kind === "link" && (
            <div>
              <Label>URL externa *</Label>
              <Input
                type="url"
                placeholder="https://..."
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
              />
            </div>
          )}

          {kind === "text" && (
            <div>
              <Label>Conteúdo *</Label>
              <Textarea
                rows={8}
                placeholder="Escreva o conteúdo (suporta quebras de linha). Use {{cliente}} para personalização."
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Ordem</Label>
              <Input type="number" value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value))} />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                Ativo (visível para corretores)
              </label>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button
            disabled={save.isPending}
            onClick={() => save.mutate()}
            className="bg-gold text-gold-foreground hover:bg-gold/90"
          >
            {save.isPending ? "Salvando..." : "Salvar material"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
