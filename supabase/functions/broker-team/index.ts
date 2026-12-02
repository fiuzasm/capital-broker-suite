import { z } from "npm:zod@3.25.76";
import { checkDatabaseError, endpoint, HttpError, serviceClient } from "../_shared/http.ts";

const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list") }).strict(),
  z
    .object({
      action: z.literal("invite"),
      email: z.string().trim().toLowerCase().email().max(254),
      full_name: z.string().trim().max(120).optional(),
    })
    .strict(),
  z.object({ action: z.literal("remove"), member_user_id: z.string().uuid() }).strict(),
]);

Deno.serve(
  endpoint(input, async (body, { userClient, callerId }) => {
    const { data: broker, error: brokerError } = await userClient
      .from("brokers")
      .select("id, full_name, email")
      .eq("user_id", callerId)
      .eq("status", "ativo")
      .maybeSingle();
    checkDatabaseError(brokerError);
    if (!broker) throw new HttpError(403, "Equipe indisponível");

    const admin = serviceClient();
    const scope = { _actor_id: callerId, _broker_id: broker.id };
    if (body.action === "list") {
      const { data, error } = await admin.rpc("get_broker_team_members", scope);
      checkDatabaseError(error);
      return { broker, members: data };
    }
    if (body.action === "remove") {
      const { error } = await admin.rpc("set_broker_team_member", {
        ...scope,
        _member_id: body.member_user_id,
        _active: false,
      });
      checkDatabaseError(error);
      return { ok: true };
    }

    const { data: existing, error: lookupError } = await admin.rpc("find_account_for_team", {
      ...scope,
      _email: body.email,
    });
    checkDatabaseError(lookupError);

    let memberId = existing as string | null;
    if (!memberId) {
      const { data, error } = await admin.auth.admin.createUser({
        email: body.email,
        email_confirm: false,
        user_metadata: { full_name: body.full_name || body.email },
      });
      if (error || !data.user)
        throw new HttpError(409, "Não foi possível incluir o membro. Tente novamente.");
      memberId = data.user.id;
    }
    const { error } = await admin.rpc("set_broker_team_member", {
      ...scope,
      _member_id: memberId,
      _active: true,
    });
    checkDatabaseError(error);
    return { ok: true };
  }),
);
