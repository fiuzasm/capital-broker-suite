import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

export function useAdminAuthorization() {
  const { role, session } = useAuth();
  return useQuery({
    queryKey: ["admin-authorization", session?.user.id],
    enabled: role === "admin" && !!session,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_can_manage_users");
      if (error) throw error;
      return data === true;
    },
  });
}
