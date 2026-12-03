import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LaunchStatus } from "@/components/partner-operations/LaunchStatus";
import { PartnerFunnel } from "@/components/partner-operations/Funnel";
import { PartnerOperations } from "@/components/partner-operations/Operations";
import { PartnerDashboard } from "@/components/partner-operations/Dashboard";
import { partnerRpc } from "@/lib/partner-operations/operator";

export type CommercialCapabilities = {
  funnel?: boolean;
  opportunities?: boolean;
  finance?: boolean;
  mfa?: boolean;
};

export const Route = createFileRoute("/_app/parcerias")({ component: Partnerships });

function Partnerships() {
  const { user, loading, role } = useAuth();
  const capabilities = useQuery({
    queryKey: ["partner-capabilities", user?.id],
    enabled: !!user && !loading,
    queryFn: () => partnerRpc<CommercialCapabilities>("partner_capabilities"),
  });
  if (loading || capabilities.isPending)
    return (
      <PageContainer>
        <p role="status">Carregando permissões…</p>
      </PageContainer>
    );
  const commercial = capabilities.data;
  if (!commercial?.funnel)
    return (
      <PageContainer>
        <PageHeader title="Parcerias comerciais" />
        {role === "admin" && user ? (
          <LaunchStatus userId={user.id} />
        ) : (
          <p role="status">Acesso indisponível para este perfil.</p>
        )}
        <Link to="/dashboard" className="mt-3 inline-block underline">
          Voltar ao painel
        </Link>
      </PageContainer>
    );
  return (
    <PageContainer className="p-3 sm:p-8 md:p-10">
      <PageHeader
        title="Parcerias comerciais"
        description="Acompanhe a captação, as indicações e a evolução das operações."
      />
      {role === "admin" && user && <LaunchStatus userId={user.id} />}
      <Tabs defaultValue="funnel">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="funnel">Funil comercial</TabsTrigger>
          {commercial.opportunities && <TabsTrigger value="operations">Oportunidades</TabsTrigger>}
          <TabsTrigger value="dashboard">Indicadores</TabsTrigger>
        </TabsList>
        <TabsContent value="funnel">
          <PartnerFunnel mfa={commercial.mfa === true} />
        </TabsContent>
        {commercial.opportunities && (
          <TabsContent value="operations">
            <PartnerOperations mfa={commercial.mfa === true} />
          </TabsContent>
        )}
        <TabsContent value="dashboard">
          <PartnerDashboard />
        </TabsContent>
      </Tabs>
    </PageContainer>
  );
}
