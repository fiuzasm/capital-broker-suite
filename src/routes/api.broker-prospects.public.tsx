import { createFileRoute } from "@tanstack/react-router";
import { captureLegacy } from "@/lib/legacy-acquisition/capture.server";

export const Route = createFileRoute("/api/broker-prospects/public")({
  server: { handlers: { POST: ({ request }) => captureLegacy(request, "prospect") } },
});
