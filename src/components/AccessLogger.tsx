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
      const key = `fc.loglogin.${session.user.id}.${session.access_token.slice(0, 10)}`;
      if (typeof window !== "undefined" && window.sessionStorage.getItem(key)) return;

      let ip: string | null = null;
      try {
        const r = await fetch("https://api.ipify.org?format=json");
        if (r.ok) ip = (await r.json()).ip ?? null;
      } catch { /* opcional */ }

      const ua = typeof navigator !== "undefined" ? navigator.userAgent : null;
      await supabase.rpc("log_access_event", {
        _event_type: "login",
        _ip: ip ?? undefined,
        _ua: ua ?? undefined,
        _metadata: {},
      });
      if (typeof window !== "undefined") window.sessionStorage.setItem(key, "1");
    })();

    return () => { cancelled = true; };
  }, []);

  return null;
}
