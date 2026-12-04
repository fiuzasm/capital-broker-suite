import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/portal/perfil")({
  beforeLoad: ({ location }) => {
    throw redirect({
      to: "/settings/account",
      search: location.search,
      hash: location.hash,
      replace: true,
    });
  },
});
