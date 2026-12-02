import { createFileRoute } from "@tanstack/react-router";
import { financeOperation } from "@/lib/credit-integration/service.server";

export const Route = createFileRoute("/api/credit-operation/$")({
  server: { handlers: { POST: ({ request }) => financeOperation(request) } },
});
