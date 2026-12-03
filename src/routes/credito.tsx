import { createFileRoute } from "@tanstack/react-router";
import { CreditLeadForm } from "@/components/legacy-acquisition/CreditLeadForm.jsx";

export const Route = createFileRoute("/credito")({ component: CreditLeadForm });
