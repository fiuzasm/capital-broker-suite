import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/portal/perfil")({
  beforeLoad: () => {
    throw redirect({ to: "/settings/account", replace: true });
  },
});
