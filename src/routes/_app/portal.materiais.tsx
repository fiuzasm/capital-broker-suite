import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/portal/materiais")({
  beforeLoad: () => {
    throw redirect({ to: "/support", replace: true });
  },
});
