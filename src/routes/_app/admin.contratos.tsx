import { createFileRoute } from "@tanstack/react-router";
import { ContractsPage } from "@/components/legacy-operations/ContractsPage.jsx";

export const Route = createFileRoute("/_app/admin/contratos")({
  component: () => <ContractsPage />,
});
