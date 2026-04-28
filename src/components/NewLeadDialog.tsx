import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useNavigate } from "@tanstack/react-router";

type Props = { open: boolean; onOpenChange: (o: boolean) => void };

export function NewLeadDialog({ open, onOpenChange }: Props) {
  const { user, role } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    client_name: "", phone: "", email: "", city: "",
    client_type: "PF" as "PF" | "PJ",
    property_value: "", desired_credit: "", monthly_income: "",
    broker_id: "" as string,
  });

  const isAdminOrManager = role === "admin" || role === "gerente";

  const { data: brokers = [] } = useQuery({
    queryKey: ["brokers-select"],
    queryFn: async () => {
      const { data } = await supabase.from("brokers").select("id, full_name, user_id").eq("status", "ativo");
      return data ?? [];
    },
    enabled: open,
  });

  const { data: myBrokerId } = useQuery({
    queryKey: ["my-broker-id", user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      const { data } = await supabase.from("brokers").select("id").eq("user_id", user.id).maybeSingle();
      return data?.id ?? null;
    },
    enabled: open && !isAdminOrManager,
  });

  const create = useMutation({
    mutationFn: async () => {
      const broker_id = isAdminOrManager ? (form.broker_id || null) : myBrokerId;
      if (!broker_id && !isAdminOrManager) throw new Error("Você não está vinculado a um corretor.");
      const payload = {
        client_name: form.client_name,
        phone: form.phone || null,
        email: form.email || null,
        city: form.city || null,
        client_type: form.client_type,
        property_value: form.property_value ? Number(form.property_value) : null,
        desired_credit: form.desired_credit ? Number(form.desired_credit) : null,
        monthly_income: form.monthly_income ? Number(form.monthly_income) : null,
        broker_id,
        status: "novo_lead" as const,
      };
      const { data, error } = await supabase.from("leads").insert(payload).select("id").single();
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      toast.success("Lead criado com sucesso");
      qc.invalidateQueries({ queryKey: ["leads-list"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      onOpenChange(false);
      navigate({ to: "/leads/$id", params: { id: data.id } });
    },
    onError: (e: any) => toast.error(e.message ?? "Erro ao criar lead"),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Novo Lead</DialogTitle></DialogHeader>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="md:col-span-2">
            <Label>Nome do cliente *</Label>
            <Input value={form.client_name} onChange={(e) => setForm({ ...form, client_name: e.target.value })} />
          </div>
          <div>
            <Label>Tipo</Label>
            <Select value={form.client_type} onValueChange={(v: "PF" | "PJ") => setForm({ ...form, client_type: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="PF">Pessoa Física</SelectItem>
                <SelectItem value="PJ">Pessoa Jurídica</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Telefone</Label>
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div>
            <Label>E-mail</Label>
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div>
            <Label>Cidade</Label>
            <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </div>
          <div>
            <Label>Valor do imóvel (R$)</Label>
            <Input type="number" value={form.property_value} onChange={(e) => setForm({ ...form, property_value: e.target.value })} />
          </div>
          <div>
            <Label>Crédito desejado (R$)</Label>
            <Input type="number" value={form.desired_credit} onChange={(e) => setForm({ ...form, desired_credit: e.target.value })} />
          </div>
          <div>
            <Label>Renda mensal (R$)</Label>
            <Input type="number" value={form.monthly_income} onChange={(e) => setForm({ ...form, monthly_income: e.target.value })} />
          </div>
          {isAdminOrManager && (
            <div>
              <Label>Corretor</Label>
              <Select value={form.broker_id} onValueChange={(v) => setForm({ ...form, broker_id: v })}>
                <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                <SelectContent>
                  {brokers.map((b: any) => <SelectItem key={b.id} value={b.id}>{b.full_name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button
            className="gradient-primary text-primary-foreground"
            disabled={!form.client_name || create.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? "Criando..." : "Criar lead"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
