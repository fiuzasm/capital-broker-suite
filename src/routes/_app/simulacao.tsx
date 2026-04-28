import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { SimulatorForm } from "@/components/SimulatorForm";
import { Calculator } from "lucide-react";

export const Route = createFileRoute("/_app/simulacao")({ component: SimulacaoPage });

function SimulacaoPage() {
  const { user } = useAuth();

  const { data: broker } = useQuery({
    queryKey: ["my-broker", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data } = await supabase.from("brokers")
        .select("full_name, email, phone").eq("user_id", user!.id).maybeSingle();
      return data;
    },
  });

  return (
    <PageContainer>
      <PageHeader
        icon={<Calculator className="h-6 w-6" />}
        title="Simulação de Crédito"
        subtitle="Calcule parcelas, CET e veja bancos compatíveis em tempo real"
      />
      <SimulatorForm
        brokerInfo={broker ? { fullName: broker.full_name, email: broker.email, phone: broker.phone ?? undefined } : undefined}
      />
    </PageContainer>
  );
}
