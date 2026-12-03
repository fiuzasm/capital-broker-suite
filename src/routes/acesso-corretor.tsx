import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/acesso-corretor")({
  beforeLoad: () => {
    throw redirect({ to: "/login" });
  },
});
