import { z } from "npm:zod@3.25.76";
import { requestCommercialDefense } from "./gateway.ts";
import { checkDatabaseError, endpoint, HttpError } from "../_shared/http.ts";

const input = z
  .object({
    lead_id: z.string().uuid(),
    bank_id: z.string().uuid().optional(),
  })
  .strict();

Deno.serve(
  endpoint(input, async (body, { userClient }) => {
    const { data: lead, error } = await userClient
      .from("leads")
      .select("client_type,property_paid_off,property_value,desired_credit,operation_type,origin")
      .eq("id", body.lead_id)
      .maybeSingle();
    checkDatabaseError(error);
    if (!lead) throw new HttpError(404, "Operação indisponível");
    if (!["cgi", "home_equity"].includes(lead.operation_type ?? "")) {
      throw new HttpError(
        400,
        "A defesa comercial está disponível para crédito com garantia de imóvel",
      );
    }
    if (/\bfcc[\s_-]*imob\b/i.test(lead.origin ?? "")) {
      throw new HttpError(403, "A defesa comercial está indisponível para esta origem");
    }

    if (body.bank_id) {
      const { data: bank, error: bankError } = await userClient
        .from("banks")
        .select("id")
        .eq("id", body.bank_id)
        .maybeSingle();
      checkDatabaseError(bankError);
      if (!bank) throw new HttpError(404, "Instituição indisponível");
    }
    const apiKey = Deno.env.get("LOVABLE_API_KEY");
    if (!apiKey) throw new HttpError(503, "A defesa comercial está temporariamente indisponível");

    const { error: auditError } = await userClient.rpc("log_commercial_defense_request", {
      _lead_id: body.lead_id,
    });
    checkDatabaseError(auditError);

    const response = await requestCommercialDefense(lead, apiKey);
    if (response.status === 429)
      throw new HttpError(429, "Limite de requisições atingido. Tente em instantes.");
    if (!response.ok) throw new HttpError(502, "Não foi possível gerar a defesa");
    const result = await response.json();
    const defense = result.choices?.[0]?.message?.content;
    if (typeof defense !== "string" || !defense.trim() || defense.length > 12_000) {
      throw new HttpError(502, "Resposta indisponível");
    }
    return { defense };
  }),
);
