import { createFileRoute } from "@tanstack/react-router";
import { partnerIntegration } from "@/lib/partner-operations/projection.server";

export const Route = createFileRoute("/integrations/fcc-imob/v1/partner-referrals")({
  server: { handlers: { POST: ({ request }) => partnerIntegration(request, "referral") } },
});
