import { createFileRoute } from "@tanstack/react-router";
import { ClientPortal } from "@/components/legacy-operations/ClientPortal";
export const Route = createFileRoute("/cliente/conta")({
  component: () => <ClientPortal page="account" />,
});
