import { createFileRoute } from "@tanstack/react-router";
import { bankReconciliation } from "@/lib/bank-integration/events.server";

export const Route = createFileRoute("/api/bank-reconciliation")({
  server: { handlers: { GET: ({ request }) => bankReconciliation(request) } },
});
