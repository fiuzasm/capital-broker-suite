import { createFileRoute } from "@tanstack/react-router";
import { captureLegacy } from "@/lib/legacy-acquisition/capture.server";

export const Route = createFileRoute("/api/leads/public")({
  server: { handlers: { POST: ({ request }) => captureLegacy(request, "credit") } },
});
