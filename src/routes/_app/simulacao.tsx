import { createFileRoute } from "@tanstack/react-router";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { SimulatorForm } from "@/components/credit-simulator/CreditProductSimulator.jsx";

export const Route = createFileRoute("/_app/simulacao")({ component: SimulacaoPage });

function SimulacaoPage() {
  return (
    <PageContainer className="p-3 sm:p-8 md:p-10 lg:p-12">
      <PageHeader
        title="Simulações de crédito"
        description="Selecione a modalidade para simular."
      />
      <SimulatorForm />
    </PageContainer>
  );
}
