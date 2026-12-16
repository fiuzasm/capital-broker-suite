import { supabase } from "@/integrations/supabase/client";

export async function bankCall<T>(input: object, signal?: AbortSignal): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const result = await fetch("/api/bank-integration", {
    method: "POST",
    signal,
    cache: "no-store",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + (data.session?.access_token ?? ""),
    },
    body: JSON.stringify(input),
  });
  const content = await result.json();
  if (!result.ok) throw new Error(content.error ?? "Integração bancária indisponível.");
  return content as T;
}
