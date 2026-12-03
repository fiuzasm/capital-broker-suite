import { createFileRoute } from "@tanstack/react-router";
import { ClientAccessAdmin } from "@/components/legacy-operations/ClientAccessAdmin";
export const Route = createFileRoute("/_app/admin/acessos-clientes")({
  component: ClientAccessAdmin,
});
