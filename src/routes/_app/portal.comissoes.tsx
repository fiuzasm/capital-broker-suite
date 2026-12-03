import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/portal/comissoes")({
  beforeLoad: () => {
    throw redirect({ to: "/commissions", replace: true });
  },
});
