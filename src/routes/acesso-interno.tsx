import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/acesso-interno")({
  beforeLoad: () => {
    throw redirect({ to: "/login" });
  },
});
