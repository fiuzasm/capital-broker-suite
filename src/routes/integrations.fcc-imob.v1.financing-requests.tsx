import { createFileRoute } from "@tanstack/react-router";
import { receiveFormalCredit } from "@/lib/credit-integration/formal.server";

export const Route = createFileRoute("/integrations/fcc-imob/v1/financing-requests")({
  server: { handlers: { POST: ({ request }) => receiveFormalCredit(request) } },
});
