import { createFileRoute } from "@tanstack/react-router";
import { legacyContracts } from "@/lib/legacy-contracts/contract.server";

export const Route = createFileRoute("/api/contracts")({
  server: {
    handlers: {
      GET: ({ request }) => legacyContracts(request),
      POST: ({ request }) => legacyContracts(request),
    },
  },
});
