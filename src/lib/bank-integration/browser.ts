import { supabase } from "@/integrations/supabase/client";

export async function bankCall<T>(input: object, signal?: AbortSignal): Promise<T> {
  const started = performance.now();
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
  const action = "action" in input && typeof input.action === "string" ? input.action : "request";
  performance.measure("bank-api:" + action, { start: started, end: performance.now() });
  if (!result.ok) throw new Error(content.error ?? "Integração bancária indisponível.");
  return content as T;
}
