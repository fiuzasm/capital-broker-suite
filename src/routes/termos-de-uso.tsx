import { createFileRoute } from "@tanstack/react-router";
import { TermsPage } from "@/components/legacy-acquisition/TermsPage.jsx";

export const Route = createFileRoute("/termos-de-uso")({ component: TermsPage });
