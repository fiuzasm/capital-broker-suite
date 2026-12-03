import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/finaciamento")({
  beforeLoad: () => {
    throw redirect({ to: "/financiamento-imobiliario" });
  },
});
