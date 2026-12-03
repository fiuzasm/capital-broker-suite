import { createFileRoute } from "@tanstack/react-router";
import { ClientLogin } from "@/components/legacy-operations/ClientPortal";
export const Route = createFileRoute("/cliente/login")({ component: ClientLogin });
