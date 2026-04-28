import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, Pencil, Trash2, Building2, Check, X } from "lucide-react";
import { fmtBRL } from "@/lib/format";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/banks")({ component: BanksPage });

type Bank = {
  id?: string;
  name: string;
  active: boolean;
  max_ltv: number | null;
  min_value: number | null;
  max_value: number | null;
  min_income: number | null;
  accepted_property_types: string[] | null;
  accepted_client_types: string[] | null;
  accepted_products: string[] | null;
  observations: string | null;
};

const EMPTY: Bank = {
  name: "", active: true, max_ltv: 60, min_value: null, max_value: null, min_income: null,
  accepted_property_types: [], accepted_client_types: ["PF", "PJ"], accepted_products: [], observations: "",
};

function BanksPage() {
  const qc = useQueryClient();
  const { role } = useAuth();
  const isAdmin = role === "admin" || role === "gerente";
  const [editing, setEditing] = useState<Bank | null>(null);
  const [open, setOpen] = useState(false);

  const { data: banks = [] } = useQuery({
    queryKey: ["banks-page"],
    queryFn: async () => (await supabase.from("banks").select("*").order("name")).data ?? [],
  });

  async function save() {
    if (!editing) return;
    if (!editing.name.trim()) return toast.error("Nome obrigatório");
    if (editing.id) {
      const { id, ...rest } = editing;
      const { error } = await supabase.from("banks").update(rest).eq("id", id);
      if (error) return toast.error(error.message);
      toast.success("Banco atualizado");
    } else {
      const { error } = await supabase.from("banks").insert(editing);
      if (error) return toast.error(error.message);
      toast.success("Banco criado");
    }
    setOpen(false); setEditing(null);
    qc.invalidateQueries({ queryKey: ["banks-page"] });
  }

  async function remove(b: Bank) {
    if (!b.id || !confirm(`Remover banco "${b.name}"?`)) return;
    const { error } = await supabase.from("banks").delete().eq("id", b.id);
    if (error) return toast.error(error.message);
    toast.success("Banco removido");
    qc.invalidateQueries({ queryKey: ["banks-page"] });
  }

  return (
    <PageContainer>
      <PageHeader
        title="Bancos Parceiros"
        description="Critérios de aceitação para sugestão automática"
        actions={isAdmin && (
          <Button onClick={() => { setEditing({ ...EMPTY }); setOpen(true); }} className="gradient-primary text-primary-foreground shadow-elegant">
            <Plus className="h-4 w-4 mr-2" /> Novo Banco
          </Button>
        )}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(banks as Bank[]).map((b) => (
          <Card key={b.id} className="p-5 border-border/60 shadow-card">
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <div className="font-bold text-primary">{b.name}</div>
                  <div className="text-xs">
                    {b.active ? <span className="text-green-600 inline-flex items-center gap-1"><Check className="h-3 w-3" />Ativo</span>
                              : <span className="text-muted-foreground inline-flex items-center gap-1"><X className="h-3 w-3" />Inativo</span>}
                  </div>
                </div>
              </div>
              {isAdmin && (
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => { setEditing({ ...b }); setOpen(true); }}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => remove(b)} className="text-destructive">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <Field label="LTV máx" value={b.max_ltv != null ? `${b.max_ltv}%` : "—"} />
              <Field label="Renda mín" value={fmtBRL(b.min_income)} />
              <Field label="Valor mín" value={fmtBRL(b.min_value)} />
              <Field label="Valor máx" value={fmtBRL(b.max_value)} />
            </div>
            <div className="mt-3 pt-3 border-t space-y-1.5 text-xs">
              <Tags label="Imóveis" items={b.accepted_property_types} />
              <Tags label="Clientes" items={b.accepted_client_types} />
              <Tags label="Produtos" items={b.accepted_products} />
            </div>
            {b.observations && (
              <div className="mt-3 pt-3 border-t text-xs text-muted-foreground italic">{b.observations}</div>
            )}
          </Card>
        ))}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing?.id ? "Editar banco" : "Novo banco"}</DialogTitle></DialogHeader>
          {editing && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Nome *</Label><Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></div>
                <div><Label>LTV máximo (%)</Label><Input type="number" value={editing.max_ltv ?? ""} onChange={(e) => setEditing({ ...editing, max_ltv: e.target.value ? Number(e.target.value) : null })} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Valor mínimo (R$)</Label><Input type="number" value={editing.min_value ?? ""} onChange={(e) => setEditing({ ...editing, min_value: e.target.value ? Number(e.target.value) : null })} /></div>
                <div><Label>Valor máximo (R$)</Label><Input type="number" value={editing.max_value ?? ""} onChange={(e) => setEditing({ ...editing, max_value: e.target.value ? Number(e.target.value) : null })} /></div>
              </div>
              <div><Label>Renda mínima (R$)</Label><Input type="number" value={editing.min_income ?? ""} onChange={(e) => setEditing({ ...editing, min_income: e.target.value ? Number(e.target.value) : null })} /></div>
              <div><Label>Tipos de imóvel aceitos (vírgula)</Label>
                <Input value={(editing.accepted_property_types ?? []).join(", ")}
                  placeholder="casa, apartamento, comercial, terreno"
                  onChange={(e) => setEditing({ ...editing, accepted_property_types: e.target.value.split(",").map(s => s.trim()).filter(Boolean) })} /></div>
              <div><Label>Tipos de cliente (vírgula)</Label>
                <Input value={(editing.accepted_client_types ?? []).join(", ")}
                  placeholder="PF, PJ"
                  onChange={(e) => setEditing({ ...editing, accepted_client_types: e.target.value.split(",").map(s => s.trim()).filter(Boolean) })} /></div>
              <div><Label>Produtos aceitos (vírgula)</Label>
                <Input value={(editing.accepted_products ?? []).join(", ")}
                  placeholder="home_equity, refinanciamento"
                  onChange={(e) => setEditing({ ...editing, accepted_products: e.target.value.split(",").map(s => s.trim()).filter(Boolean) })} /></div>
              <div><Label>Observações</Label><Textarea value={editing.observations ?? ""} onChange={(e) => setEditing({ ...editing, observations: e.target.value })} /></div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="active" checked={editing.active} onChange={(e) => setEditing({ ...editing, active: e.target.checked })} />
                <Label htmlFor="active" className="cursor-pointer">Banco ativo</Label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={save} className="gradient-primary text-primary-foreground">Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="font-medium">{value}</div>
    </div>
  );
}
function Tags({ label, items }: { label: string; items: string[] | null }) {
  if (!items?.length) return null;
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <span className="text-muted-foreground">{label}:</span>
      {items.map((i) => <span key={i} className="px-1.5 py-0.5 rounded bg-secondary text-[10px] font-medium">{i}</span>)}
    </div>
  );
}
