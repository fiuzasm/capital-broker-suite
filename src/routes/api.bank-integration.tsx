import { createFileRoute } from "@tanstack/react-router";
import { bankOperator } from "@/lib/bank-integration/operator.server";

export const Route = createFileRoute("/api/bank-integration")({
  server: { handlers: { POST: ({ request }) => bankOperator(request) } },
});
