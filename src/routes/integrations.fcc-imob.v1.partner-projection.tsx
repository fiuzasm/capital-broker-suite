import { createFileRoute } from "@tanstack/react-router";
import { partnerIntegration } from "@/lib/partner-operations/projection.server";

export const Route = createFileRoute("/integrations/fcc-imob/v1/partner-projection")({
  server: { handlers: { POST: ({ request }) => partnerIntegration(request, "projection") } },
});
