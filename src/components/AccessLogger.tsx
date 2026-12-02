import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Registra um evento "login" no access_logs uma única vez por sessão (por usuário).
 * Usa sessionStorage para evitar duplicar entre navegações no mesmo tab.
 */
export function AccessLogger() {
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    done.current = true;

    let cancelled = false;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || cancelled) return;
      const key = `fc.loglogin.${session.user.id}`;
      if (typeof window !== "undefined" && window.sessionStorage.getItem(key)) return;

      const { error } = await supabase.rpc("log_access_event", { _event_type: "login" });
      if (!error) window.sessionStorage.setItem(key, "1");
    })();

    return () => { cancelled = true; };
  }, []);

  return null;
}
