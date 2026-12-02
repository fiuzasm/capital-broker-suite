import { createFileRoute } from "@tanstack/react-router";
import { portalRequest } from "@/lib/identity/portal.server";

export const Route = createFileRoute("/portal-externo")({
  server: {
    handlers: {
      GET: ({ request }) => portalRequest(request),
    },
  },
});
