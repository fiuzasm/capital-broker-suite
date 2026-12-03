import { createFileRoute } from "@tanstack/react-router";
import { SimpleFinancingLeadPage } from "@/components/legacy-acquisition/FinancingLeadForm.jsx";

export const Route = createFileRoute("/financiamento-imobiliario")({
  component: SimpleFinancingLeadPage,
});
