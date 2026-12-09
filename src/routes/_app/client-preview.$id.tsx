import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { fmtBRLFull, fmtDate, STATUS_LABELS } from "@/lib/format";

function ClientPreview() {
  const { id } = Route.useParams();
  const { user, role } = useAuth();
  const result = useQuery({
    queryKey: ["legacy-client-preview", user?.id, id],
    enabled: !!role && z.string().uuid().safeParse(id).success,
    retry: false,
    networkMode: "always",
    queryFn: async () => {
      const query = await supabase
        .from("leads")
        .select("operation_id,desired_credit,updated_at,status,products(name)")
        .eq("id", id)
        .maybeSingle()
        .overrideTypes<
          {
            operation_id: string | null;
            desired_credit: number | null;
            updated_at: string;
            status: string;
            products: { name: string } | null;
          },
          { merge: false }
        >();
      if (query.error) throw query.error;
      return query.data;
    },
  });
  const operation = result.data;
  return (
    <PageContainer>
      <PageHeader
        title="Prévia do Portal do Cliente"
        description="Resumo da operação disponível para acompanhamento."
      />
      <Link to="/leads/$id" params={{ id }} className="underline">
        Voltar à operação
      </Link>
      {result.isFetching ? (
        <p role="status">Carregando prévia…</p>
      ) : operation ? (
        <Card className="mt-4 max-w-xl space-y-2 p-5">
          <h2 className="font-semibold">{operation.products?.name ?? "Operação de crédito"}</h2>
          {operation.operation_id && <p>Protocolo {operation.operation_id}</p>}
          <p>{STATUS_LABELS[operation.status] ?? "Em acompanhamento"}</p>
          <p>
            Crédito solicitado{" "}
            {operation.desired_credit == null ? "a definir" : fmtBRLFull(operation.desired_credit)}
          </p>
          <p>Atualização em {fmtDate(operation.updated_at)}</p>
        </Card>
      ) : (
        <p role="status">Operação indisponível para este acesso.</p>
      )}
    </PageContainer>
  );
}
export const Route = createFileRoute("/_app/client-preview/$id")({ component: ClientPreview });
