import { createFileRoute } from "@tanstack/react-router";
import { bankOperator } from "@/lib/bank-integration/operator.server";
import { withBankTimings } from "@/lib/bank-integration/timing.server";

export const Route = createFileRoute("/api/bank-integration")({
  server: { handlers: { POST: ({ request }) => withBankTimings(() => bankOperator(request)) } },
});
