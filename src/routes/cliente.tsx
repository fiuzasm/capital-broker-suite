import { createFileRoute } from "@tanstack/react-router";
import { ClientPortalLayout } from "@/components/legacy-operations/ClientPortal";
export const Route = createFileRoute("/cliente")({ component: ClientPortalLayout });
