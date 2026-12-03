import { createFileRoute } from "@tanstack/react-router";
import { AboutCapital } from "@/components/legacy-acquisition/AcquisitionPages";

export const Route = createFileRoute("/quem-somos")({ component: AboutCapital });
