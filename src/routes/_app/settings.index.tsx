import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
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
          <Card className="space-y-3 p-5 border-border/60">
            <h2 className="font-semibold">Marca institucional</h2>
            <p className="font-medium">Ferreira Costa Capital</p>
            <p className="text-sm text-muted-foreground">
              A edição da marca está indisponível nesta plataforma.
            </p>
          </Card>
        </TabsContent>

        <TabsContent value="webhooks">
          <Card className="space-y-3 p-5 border-border/60">
            <h2 className="font-semibold">Integrações e webhooks</h2>
            <p className="text-sm text-muted-foreground">
              A configuração de webhooks está indisponível nesta plataforma.
            </p>
          </Card>
        </TabsContent>
      </Tabs>
    </PageContainer>
  );
}
