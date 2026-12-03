import { createFileRoute } from "@tanstack/react-router";
import { ProspectPage } from "@/components/legacy-acquisition/AcquisitionPages";

export const Route = createFileRoute("/seja-parceiro")({ component: ProspectPage });
