import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/portal/clientes/")({
  beforeLoad: () => {
    throw redirect({ to: "/leads", replace: true });
  },
});
