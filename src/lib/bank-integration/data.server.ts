import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { BankError } from "./engine.server";
import type { Bank, BankOperation } from "./contract";

export const db = supabaseAdmin as SupabaseClient;

export function checked<T>(result: { data: T; error: { code?: string } | null }): T {
  if (result.error) {
    if (["23505", "23514"].includes(result.error.code ?? ""))
      throw new BankError(409, "A operação conflita com um registro existente.");
    throw new BankError(503, "Persistência da integração indisponível.");
  }
  return result.data;
}

export async function requireAdmin(request: Request, mfa = false) {
  const token = request.headers.get("authorization")?.match(/^Bearer ([\w.-]+)$/)?.[1];
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!token || token.length > 4096 || !url || !key)
    throw new BankError(401, "Entre na sua conta para continuar.");
  const client = createClient(url, key, {
    global: { headers: { Authorization: "Bearer " + token } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const auth = await client.auth.getClaims(token);
  if (auth.error || !auth.data?.claims.sub) throw new BankError(401, "Sua sessão expirou.");
  if (checked(await client.rpc("bank_integration_admin")) !== true)
    throw new BankError(403, "Acesso exclusivo de administradores ativos.");
  if (mfa && auth.data.claims.aal !== "aal2")
    throw new BankError(403, "Confirme o MFA para acessar a importação de carteiras.");
  return auth.data.claims.sub;
}

export async function leadClient(lead: string): Promise<string | null> {
  return (
    checked(
      await db
        .from("bank_lead_clients")
        .select("engine_client_id")
        .eq("lead_id", lead)
        .maybeSingle(),
    )?.engine_client_id ?? null
  );
}

export async function change(
  lead: string,
  institution: Bank,
  actor: string,
  action: string,
  data: object,
) {
  return checked(
    await db.rpc("bank_change_operation", {
      p_lead: lead,
      p_institution: institution,
      p_actor: actor,
      p_action: action,
      p_data: data,
    }),
  ) as BankOperation;
}

export async function operation(lead: string, institution: Bank) {
  return checked(
    await db
      .from("bank_operations")
      .select("*")
      .eq("lead_id", lead)
      .eq("institution", institution)
      .eq("active", true)
      .maybeSingle(),
  ) as BankOperation | null;
}

export function bankResponse(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

export function bankFailure(error: unknown) {
  if (error instanceof BankError) return bankResponse({ error: error.message }, error.status);
  console.warn(JSON.stringify({ source: "bank_integration", error: "unavailable" }));
  return bankResponse({ error: "Integração bancária indisponível." }, 503);
}
