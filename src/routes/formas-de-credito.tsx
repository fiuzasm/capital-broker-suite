import { createFileRoute } from "@tanstack/react-router";
import { AcquisitionHome } from "@/components/legacy-acquisition/AcquisitionPages";

export const Route = createFileRoute("/formas-de-credito")({ component: AcquisitionHome });
