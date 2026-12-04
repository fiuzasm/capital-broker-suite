import { supabase } from "@/integrations/supabase/client";

const inFlight = new Map<string, Promise<{ data: boolean | null; error: unknown }>>();

export function checkOperationalAccess(accessToken: string) {
  const existing = inFlight.get(accessToken);
  if (existing) return existing;
  const request = Promise.resolve(supabase.rpc("is_operational_user")).finally(() => {
    inFlight.delete(accessToken);
  });
  inFlight.set(accessToken, request);
  return request;
}
