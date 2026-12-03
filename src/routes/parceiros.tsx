import { createFileRoute } from "@tanstack/react-router";
import { ProspectPage } from "@/components/legacy-acquisition/AcquisitionPages";

export const Route = createFileRoute("/parceiros")({ component: ProspectPage });
