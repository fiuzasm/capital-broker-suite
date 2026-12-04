import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Building2, Package, Webhook, Palette } from "lucide-react";

export const Route = createFileRoute("/_app/settings/")({ component: SettingsPage });

function SettingsPage() {
  const { role } = useAuth();
  if (role !== "admin" && role !== "gerente") {
    return (
      <PageContainer>
        <PageHeader
          title="Configurações"
          description="Acesso restrito à administração e gerência."
        />
      </PageContainer>
    );
  }
  return <InstitutionalSettings />;
}

function InstitutionalSettings() {
  const { data: banks = [] } = useQuery({
    queryKey: ["banks"],
    queryFn: async () => (await supabase.from("banks").select("*").order("name")).data ?? [],
  });
  const { data: products = [] } = useQuery({
    queryKey: ["products"],
    queryFn: async () => (await supabase.from("products").select("*").order("name")).data ?? [],
  });

  return (
    <PageContainer>
      <PageHeader
        title="Configurações"
        description="Personalização, bancos parceiros, produtos e integrações"
      />

      <Tabs defaultValue="banks">
        <TabsList className="mb-6">
          <TabsTrigger value="banks">
            <Building2 className="h-4 w-4 mr-2" />
            Bancos
          </TabsTrigger>
          <TabsTrigger value="products">
            <Package className="h-4 w-4 mr-2" />
            Produtos
          </TabsTrigger>
          <TabsTrigger value="brand">
            <Palette className="h-4 w-4 mr-2" />
            Marca
          </TabsTrigger>
          <TabsTrigger value="webhooks">
            <Webhook className="h-4 w-4 mr-2" />
            Webhooks
          </TabsTrigger>
        </TabsList>

        <TabsContent value="banks">
          <Card className="p-6 border-border/60 shadow-card">
            <h2 className="font-bold text-primary mb-4">Bancos Parceiros</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {banks.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between p-3 rounded-lg border bg-secondary/30"
                >
                  <div>
                    <div className="font-semibold">{b.name}</div>
                    {b.notes && <div className="text-xs text-muted-foreground">{b.notes}</div>}
                  </div>
                  <span
                    className={`text-[10px] font-bold uppercase px-2 py-1 rounded-full ${b.active ? "bg-success/10 text-success-text" : "bg-muted text-muted-foreground"}`}
                  >
                    {b.active ? "Ativo" : "Inativo"}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="products">
          <Card className="p-6 border-border/60 shadow-card">
            <h2 className="font-bold text-primary mb-4">Produtos de Crédito</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {products.map((p) => (
                <div
                  key={p.id}
                  className="p-4 rounded-lg border bg-gradient-to-br from-secondary/40 to-card"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Package className="h-4 w-4 text-gold-text" />
                    <div className="font-semibold">{p.name}</div>
                  </div>
                  {p.description && (
                    <div className="text-xs text-muted-foreground">{p.description}</div>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="brand">
          <Card className="p-6 border-border/60 shadow-card">
            <h2 className="font-bold text-primary mb-4">Personalização da Marca</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-2xl">
              <div>
                <Label>Nome da empresa</Label>
                <Input defaultValue="Ferreira Costa Capital" />
              </div>
              <div>
                <Label>Slogan</Label>
                <Input defaultValue="Crédito com garantia de imóvel" />
              </div>
              <div>
                <Label>Cor primária</Label>
                <div className="flex gap-2 items-center">
                  <div className="h-10 w-10 rounded-md gradient-primary border" />
                  <Input defaultValue="#0A1F44" />
                </div>
              </div>
              <div>
                <Label>Cor de destaque</Label>
                <div className="flex gap-2 items-center">
                  <div className="h-10 w-10 rounded-md gradient-gold border" />
                  <Input defaultValue="#C9A961" />
                </div>
              </div>
            </div>
            <Button className="mt-4 gradient-primary text-primary-foreground">Salvar marca</Button>
          </Card>
        </TabsContent>

        <TabsContent value="webhooks">
          <Card className="p-6 border-border/60 shadow-card">
            <h2 className="font-bold text-primary mb-1">Integrações & Webhooks</h2>
            <p className="text-sm text-muted-foreground mb-4">
              Conecte com WhatsApp, n8n, Evolution API e outros sistemas.
            </p>
            <div className="space-y-3 max-w-2xl">
              <div>
                <Label>URL Webhook — Evolution API (WhatsApp)</Label>
                <Input placeholder="https://evolution.api.com/webhook/..." />
              </div>
              <div>
                <Label>URL Webhook — n8n</Label>
                <Input placeholder="https://n8n.example.com/webhook/..." />
              </div>
              <div>
                <Label>Secret de validação</Label>
                <Input type="password" placeholder="••••••••" />
              </div>
              <Button className="gradient-primary text-primary-foreground">Salvar webhooks</Button>
            </div>
          </Card>
        </TabsContent>
      </Tabs>
    </PageContainer>
  );
}
