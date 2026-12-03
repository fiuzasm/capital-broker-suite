import { createFileRoute } from "@tanstack/react-router";
import { fipeRequest } from "@/lib/legacy-credit/fipe.server";

export const Route = createFileRoute("/api/fipe")({
  server: { handlers: { GET: ({ request }) => fipeRequest(request) } },
});
