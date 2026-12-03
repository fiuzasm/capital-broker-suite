import type { ReactNode } from "react";
import { useAuth } from "@/hooks/useAuth";
import { PageContainer } from "@/components/PageHeader";

export function LegacyOperator({ children }: { children: ReactNode }) {
  const { role, loading } = useAuth();
  if (loading)
    return (
      <PageContainer>
        <p role="status">Carregando permissões…</p>
      </PageContainer>
    );
  if (role !== "admin" && role !== "gerente") {
    return (
      <PageContainer>
        <p role="status">Área disponível para a equipe interna.</p>
      </PageContainer>
    );
  }
  return children;
}
