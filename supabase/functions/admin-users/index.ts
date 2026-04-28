// Edge function: gerenciar usuários e papéis (admin only)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

// Aceita qualquer subdomínio *.lovable.app / *.lovableproject.com (preview, sandbox, custom) + localhost.
function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  try {
    const url = new URL(origin);
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return true;
    if (url.hostname.endsWith(".lovable.app")) return true;
    if (url.hostname.endsWith(".lovableproject.com")) return true;
    if (url.hostname === "capital-broker-suite.lovable.app") return true;
  } catch { /* ignore */ }
  return false;
}

function corsHeaders(origin: string | null) {
  const allow = isAllowedOrigin(origin) ? origin! : "*";
  return {
    "Access-Control-Allow-Origin": allow,
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

type Action =
  | { action: "list" }
  | { action: "set_role"; user_id: string; role: "admin" | "gerente" | "corretor" }
  | { action: "delete_user"; user_id: string }
  | { action: "approve_user"; user_id: string }
  | { action: "reject_user"; user_id: string };

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  const headers = corsHeaders(origin);

  if (req.method === "OPTIONS") return new Response(null, { headers });

  const json = (payload: unknown, status = 200) =>
    new Response(JSON.stringify(payload), {
      status,
      headers: { ...headers, "Content-Type": "application/json" },
    });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;

    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace("Bearer ", "");
    if (!token) return json({ error: "Não autenticado" }, 401);

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData } = await userClient.auth.getUser(token);
    const callerId = userData.user?.id;
    if (!callerId) return json({ error: "Sessão inválida" }, 401);

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    const { data: roleRow } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", callerId)
      .eq("role", "admin")
      .maybeSingle();
    if (!roleRow) return json({ error: "Apenas admins" }, 403);

    const body = (await req.json()) as Action;

    if (body.action === "list") {
      const { data: list, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
      if (error) throw error;
      const ids = list.users.map((u) => u.id);
      const { data: roles } = await admin.from("user_roles").select("user_id, role").in("user_id", ids);
      const { data: profiles } = await admin
        .from("profiles")
        .select("id, full_name, phone, approval_status, approved_at")
        .in("id", ids);
      const rolesMap = new Map<string, string[]>();
      roles?.forEach((r) => {
        const arr = rolesMap.get(r.user_id) ?? [];
        arr.push(r.role);
        rolesMap.set(r.user_id, arr);
      });
      const profMap = new Map(profiles?.map((p) => [p.id, p]));
      const users = list.users.map((u) => ({
        id: u.id,
        email: u.email,
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at,
        full_name: profMap.get(u.id)?.full_name ?? null,
        phone: profMap.get(u.id)?.phone ?? null,
        roles: rolesMap.get(u.id) ?? [],
        approval_status: profMap.get(u.id)?.approval_status ?? "pending",
        approved_at: profMap.get(u.id)?.approved_at ?? null,
      }));
      return json({ users });
    }

    if (body.action === "set_role") {
      const { user_id, role } = body;
      if (!user_id || typeof user_id !== "string") return json({ error: "user_id inválido" }, 400);
      if (!["admin", "gerente", "corretor"].includes(role)) return json({ error: "Role inválido" }, 400);
      await admin.from("user_roles").delete().eq("user_id", user_id);
      const { error } = await admin.from("user_roles").insert({ user_id, role });
      if (error) throw error;
      return json({ ok: true });
    }

    if (body.action === "approve_user") {
      if (!body.user_id || typeof body.user_id !== "string") return json({ error: "user_id inválido" }, 400);
      const { error } = await admin
        .from("profiles")
        .update({ approval_status: "approved", approved_at: new Date().toISOString(), approved_by: callerId })
        .eq("id", body.user_id);
      if (error) throw error;
      return json({ ok: true });
    }

    if (body.action === "reject_user") {
      if (!body.user_id || typeof body.user_id !== "string") return json({ error: "user_id inválido" }, 400);
      if (body.user_id === callerId) return json({ error: "Você não pode rejeitar a si mesmo" }, 400);
      const { error } = await admin
        .from("profiles")
        .update({ approval_status: "rejected", approved_at: new Date().toISOString(), approved_by: callerId })
        .eq("id", body.user_id);
      if (error) throw error;
      return json({ ok: true });
    }

    if (body.action === "delete_user") {
      if (!body.user_id || typeof body.user_id !== "string") return json({ error: "user_id inválido" }, 400);
      if (body.user_id === callerId) return json({ error: "Você não pode excluir a si mesmo" }, 400);
      const { error } = await admin.auth.admin.deleteUser(body.user_id);
      if (error) throw error;
      return json({ ok: true });
    }

    return json({ error: "Ação desconhecida" }, 400);
  } catch (e) {
    // Log detalhado apenas no servidor; resposta genérica para o cliente
    console.error("[admin-users] error:", e);
    return json({ error: "Erro interno ao processar solicitação" }, 500);
  }
});
