import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MessageCircle, Mail, Copy } from "lucide-react";
import { toast } from "sonner";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

export const Route = createFileRoute("/_app/messages")({ component: MessagesPage });

function MessagesPage() {
  const [tab, setTab] = useState("whatsapp");
  const { data: templates = [] } = useQuery({
    queryKey: ["templates"],
    queryFn: async () => (await supabase.from("message_templates").select("*").order("title")).data ?? [],
  });

  const filtered = templates.filter((t) => t.channel === tab);

  function copy(text: string) {
    navigator.clipboard.writeText(text);
    toast.success("Mensagem copiada!");
  }

  return (
    <PageContainer>
      <PageHeader title="Mensagens Prontas" description="Templates para WhatsApp e e-mail. Use {{cliente}} para personalizar." />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-6">
          <TabsTrigger value="whatsapp"><MessageCircle className="h-4 w-4 mr-2" />WhatsApp</TabsTrigger>
          <TabsTrigger value="email"><Mail className="h-4 w-4 mr-2" />E-mail</TabsTrigger>
        </TabsList>

        <TabsContent value={tab}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filtered.map((t) => (
              <Card key={t.id} className="p-5 border-border/60 shadow-card hover:shadow-elegant transition-all">
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <div className="font-bold text-primary">{t.title}</div>
                    {t.category && <div className="text-[10px] uppercase tracking-wider text-gold mt-0.5">{t.category}</div>}
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => copy(t.body)}>
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
                <p className="text-sm text-muted-foreground bg-secondary/40 p-3 rounded-lg whitespace-pre-wrap">{t.body}</p>
              </Card>
            ))}
            {filtered.length === 0 && (
              <Card className="p-8 col-span-2 text-center text-muted-foreground">Nenhum template para {tab}</Card>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </PageContainer>
  );
}
