import { createFileRoute } from "@tanstack/react-router";
import { bankWebhook } from "@/lib/bank-integration/events.server";

export const Route = createFileRoute("/api/bank-webhook")({
  server: { handlers: { POST: ({ request }) => bankWebhook(request) } },
});
