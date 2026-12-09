import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/portal/clientes/$id")({
  beforeLoad: ({ params, location }) => {
    throw redirect({
      to: "/leads/$id",
      params,
      search: location.search,
      hash: location.hash,
      replace: true,
    });
  },
});
