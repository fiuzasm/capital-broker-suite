import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export async function partnerRpc<T>(name: string, args?: Record<string, unknown>) {
  const { data, error } = await (supabase as SupabaseClient).rpc(name, args);
  if (error) throw Error(error.code);
  return data as T;
}

export function partnerError(error: unknown) {
  const code = error instanceof Error ? error.message : "";
  if (code === "42501")
    return "Ação indisponível para este perfil, estado ou nível de autenticação.";
  if (code === "PT409" || code === "23505")
    return "O registro mudou ou já foi processado. Atualize a consulta.";
  if (code === "22023" || code === "22P02" || code === "23514")
    return "Confira os valores e as condições da operação.";
  return "A operação não pôde ser concluída.";
}
