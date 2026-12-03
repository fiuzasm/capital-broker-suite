import { createFileRoute } from "@tanstack/react-router";
import { ClientPortal } from "@/components/legacy-operations/ClientPortal";
export const Route = createFileRoute("/cliente/notificacoes")({
  component: () => <ClientPortal page="notifications" />,
});
