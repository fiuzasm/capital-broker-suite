import { createFileRoute } from "@tanstack/react-router";
import { ClientPortal } from "@/components/legacy-operations/ClientPortal";
export const Route = createFileRoute("/cliente/")({
  component: () => <ClientPortal page="operations" />,
});
