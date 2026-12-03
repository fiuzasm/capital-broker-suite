import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/portal/clientes/$id")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/leads/$id", params, replace: true });
  },
});
