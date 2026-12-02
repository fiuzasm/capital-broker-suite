import { createFileRoute } from "@tanstack/react-router";
import { portalRequest } from "@/lib/identity/portal.server";

export const Route = createFileRoute("/portal-externo/$action")({
  server: {
    handlers: {
      GET: ({ request, params }) => portalRequest(request, params.action),
      POST: ({ request, params }) => portalRequest(request, params.action),
    },
  },
});
