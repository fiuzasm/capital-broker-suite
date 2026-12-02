import { createFileRoute } from "@tanstack/react-router";
import { financeRequest } from "@/lib/credit-integration/service.server";

export const Route = createFileRoute("/integrations/fcc-imob/v1/$")({
  server: {
    handlers: {
      GET: ({ request }) => financeRequest(request),
      POST: ({ request }) => financeRequest(request),
    },
  },
});
