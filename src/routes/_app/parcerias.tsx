import { createFileRoute, redirect } from "@tanstack/react-router";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

export const Route = createFileRoute("/_app/parcerias")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return { commercial: {} as CommercialCapabilities };
    const commercial = await partnerRpc<CommercialCapabilities>("partner_capabilities").catch(
      () => null,
    );
    if (!commercial?.funnel) throw redirect({ to: "/dashboard", replace: true });
    return { commercial };
  },
  component: Partnerships,
});

function Partnerships() {
  const { commercial } = Route.useRouteContext();
  if (!commercial.funnel) return null;
  return (
    <PageContainer className="p-3 sm:p-8 md:p-10">
      <PageHeader
        title="Parcerias comerciais"
        description="Acompanhe a captação, as indicações e a evolução das operações."
      />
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
