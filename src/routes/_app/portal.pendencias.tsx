import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/portal/pendencias")({
  beforeLoad: () => {
    throw redirect({ to: "/pending", replace: true });
  },
});
