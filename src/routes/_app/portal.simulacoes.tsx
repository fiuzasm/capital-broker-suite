import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/portal/simulacoes")({
  beforeLoad: () => {
    throw redirect({ to: "/simulacao", replace: true });
  },
});
