import { createFileRoute } from "@tanstack/react-router";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { SimulatorForm } from "@/components/credit-simulator/CreditProductSimulator.jsx";

export const Route = createFileRoute("/_app/simulacao")({ component: SimulacaoPage });

function SimulacaoPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Simulações de crédito"
        description="Selecione a modalidade para simular."
      />
      <SimulatorForm />
    </PageContainer>
  );
}
