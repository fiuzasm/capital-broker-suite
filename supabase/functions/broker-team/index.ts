// Edge function: corretor gerencia sua equipe (convidar / listar / remover)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  try {
    const url = new URL(origin);
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return true;
    if (url.hostname.endsWith(".lovable.app")) return true;
    if (url.hostname.endsWith(".lovableproject.com")) return true;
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
  | { action: "invite"; email: string; full_name?: string }
  | { action: "remove"; member_user_id: string };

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

    // Encontrar o broker do corretor logado
    const { data: brokerRow } = await admin
      .from("brokers")
      .select("id, full_name, email")
      .eq("user_id", callerId)
      .maybeSingle();
    if (!brokerRow) return json({ error: "Você não é um corretor cadastrado" }, 403);

    const body = (await req.json()) as Action;

    if (body.action === "list") {
      const { data: members } = await admin
        .from("broker_members")
        .select("id, member_user_id, status, created_at")
        .eq("broker_id", brokerRow.id)
        .eq("status", "active")
        .order("created_at", { ascending: false });

      const ids = members?.map((m) => m.member_user_id) ?? [];
      let profiles: Array<{ id: string; full_name: string | null; approval_status: string }> = [];
      const emailMap = new Map<string, string | null>();

      if (ids.length) {
        const { data: profs } = await admin
          .from("profiles")
          .select("id, full_name, approval_status")
          .in("id", ids);
        profiles = profs ?? [];
        for (const id of ids) {
          const { data: u } = await admin.auth.admin.getUserById(id);
          emailMap.set(id, u.user?.email ?? null);
        }
      }
      const profMap = new Map(profiles.map((p) => [p.id, p]));
      const result = (members ?? []).map((m) => ({
        id: m.id,
        member_user_id: m.member_user_id,
        created_at: m.created_at,
        full_name: profMap.get(m.member_user_id)?.full_name ?? null,
        email: emailMap.get(m.member_user_id) ?? null,
        approval_status: profMap.get(m.member_user_id)?.approval_status ?? "pending",
      }));
      return json({ broker: brokerRow, members: result });
    }

    if (body.action === "invite") {
      const email = (body.email ?? "").trim().toLowerCase();
      const fullName = (body.full_name ?? "").trim();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return json({ error: "E-mail inválido" }, 400);
      }

      // Procura usuário por email
      const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
      let target = list.users.find((u) => (u.email ?? "").toLowerCase() === email);

      if (!target) {
        // Cria novo usuário (precisa definir senha depois via reset)
        const { data: created, error: createErr } = await admin.auth.admin.createUser({
          email,
          email_confirm: true,
          user_metadata: { full_name: fullName || email },
        });
        if (createErr) return json({ error: createErr.message }, 400);
        target = created.user!;
        // Marca como pendente de aprovação pelo admin
        await admin.from("profiles").update({
          full_name: fullName || email,
          approval_status: "pending",
        }).eq("id", target.id);
      }

      // Não permitir vincular admins/gerentes como funcionários
      const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", target.id);
      const isPrivileged = roles?.some((r) => r.role === "admin" || r.role === "gerente");
      if (isPrivileged) return json({ error: "Este usuário não pode ser adicionado como funcionário" }, 400);

      // Já é dono de outro broker? então não pode virar membro de outro
      const { data: ownedBroker } = await admin
        .from("brokers")
        .select("id")
        .eq("user_id", target.id)
        .maybeSingle();
      if (ownedBroker && ownedBroker.id !== brokerRow.id) {
        return json({ error: "Este usuário já é um corretor independente" }, 400);
      }

      // Insere vínculo (idempotente via UNIQUE)
      const { error: insErr } = await admin
        .from("broker_members")
        .upsert(
          {
            broker_id: brokerRow.id,
            member_user_id: target.id,
            invited_by: callerId,
            status: "active",
          },
          { onConflict: "broker_id,member_user_id" },
        );
      if (insErr) return json({ error: insErr.message }, 500);

      // Envia link mágico / convite por e-mail (cliente pode definir senha)
      try {
        await admin.auth.admin.generateLink({ type: "recovery", email });
      } catch { /* ignore */ }

      return json({ ok: true, member_user_id: target.id });
    }

    if (body.action === "remove") {
      if (!body.member_user_id) return json({ error: "member_user_id obrigatório" }, 400);
      const { error } = await admin
        .from("broker_members")
        .delete()
        .eq("broker_id", brokerRow.id)
        .eq("member_user_id", body.member_user_id);
      if (error) return json({ error: error.message }, 500);
      return json({ ok: true });
    }

    return json({ error: "Ação desconhecida" }, 400);
  } catch (e) {
    console.error("[broker-team] error:", e);
    return json({ error: "Erro interno" }, 500);
  }
});
