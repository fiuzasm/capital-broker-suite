import { supabase } from "@/integrations/supabase/client";

export async function fetchFipe(path: string) {
  const { data } = await supabase.auth.getSession();
  return fetch(path, {
    headers: data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {},
  });
}
