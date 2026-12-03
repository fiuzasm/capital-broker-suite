import { createFileRoute } from "@tanstack/react-router";
import { LegacyOperator } from "@/components/legacy-operations/LegacyOperator";
import { BrokerProspectsPage } from "@/components/legacy-operations/BrokerProspects.jsx";

export const Route = createFileRoute("/_app/broker-prospects")({
  component: () => (
    <LegacyOperator>
      <BrokerProspectsPage />
    </LegacyOperator>
  ),
});
