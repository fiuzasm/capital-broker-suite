import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { checkOperationalAccess } from "@/lib/operational-access";
import { supabase } from "@/integrations/supabase/client";
import type { Session, User } from "@supabase/supabase-js";

export type AppRole = "admin" | "gerente" | "corretor";

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  role: AppRole | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let revision = 0;
    let lastUserId: string | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const { data: sub } = supabase.auth.onAuthStateChange((_event, currentSession) => {
      const request = ++revision;
      clearTimeout(timer);
      const userId = currentSession?.user.id;
      if (lastUserId !== userId) {
        queryClient.clear();
        setRole(null);
        setLoading(!!userId);
        lastUserId = userId;
      }
      setSession(currentSession);
      setUser(currentSession?.user ?? null);
      if (!currentSession) {
        setRole(null);
        setLoading(false);
        return;
      }
      timer = setTimeout(async () => {
        try {
          const [access, currentRole] = await Promise.all([
            checkOperationalAccess(currentSession.access_token),
            supabase
              .from("user_roles")
              .select("role")
              .eq("user_id", currentSession.user.id)
              .order("role", { ascending: true })
              .limit(1)
              .maybeSingle(),
          ]);
          if (request !== revision) return;
          setRole(
            !access.error && access.data === true && !currentRole.error
              ? (currentRole.data?.role ?? null)
              : null,
          );
        } catch {
          if (request === revision) setRole(null);
        } finally {
          if (request === revision) setLoading(false);
        }
      }, 0);
    });
    return () => {
      revision++;
      clearTimeout(timer);
      sub.subscription.unsubscribe();
    };
  }, [queryClient]);

  async function signOut() {
    try {
      await supabase.rpc("log_access_event", {
        _event_type: "logout",
      });
    } catch {
      /* não bloqueia o logout */
    }
    await supabase.auth.signOut();
    setRole(null);
    window.location.href = "/login";
  }

  return (
    <AuthContext.Provider value={{ user, session, role, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
