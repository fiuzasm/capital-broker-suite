import { z } from "npm:zod@3.25.76";
import { checkDatabaseError, endpoint, HttpError, serviceClient } from "../_shared/http.ts";

const target = { user_id: z.string().uuid() };
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list"), page: z.number().int().positive().optional() }).strict(),
  z
    .object({
      action: z.literal("set_role"),
      ...target,
      role: z.enum(["admin", "gerente", "corretor"]),
    })
    .strict(),
  z.object({ action: z.literal("approve_user"), ...target }).strict(),
  z.object({ action: z.literal("reject_user"), ...target }).strict(),
  z.object({ action: z.literal("delete_user"), ...target }).strict(),
]);

Deno.serve(
  endpoint(input, async (body, { userClient }) => {
    const { data: isAdmin, error: roleError } = await userClient.rpc("admin_can_manage_users");
    checkDatabaseError(roleError);
    if (isAdmin !== true) throw new HttpError(403, "Acesso administrativo necessário");

    if (body.action !== "list") {
      const args = { _target_user_id: body.user_id };
      const { error } =
        body.action === "set_role"
          ? await userClient.rpc("admin_set_user_role", { ...args, _role: body.role })
          : await userClient.rpc(
              {
                approve_user: "admin_approve_user",
                reject_user: "admin_reject_user",
                delete_user: "admin_delete_user",
              }[body.action],
              args,
            );
      checkDatabaseError(error);
      return { ok: true };
    }

    const { data: list, error } = await serviceClient().auth.admin.listUsers({
      page: body.page ?? 1,
      perPage: 200,
    });
    if (error) throw new HttpError(502, "Não foi possível listar usuários");
    const ids = list.users.map((user) => user.id);
    if (!ids.length) return { users: [], nextPage: null };
    const [roles, profiles] = await Promise.all([
      userClient.from("user_roles").select("user_id, role").in("user_id", ids),
      userClient
        .from("profiles")
        .select("id, full_name, approval_status, approved_at")
        .in("id", ids),
    ]);
    checkDatabaseError(roles.error);
    checkDatabaseError(profiles.error);
    const profileById = new Map(profiles.data?.map((profile) => [profile.id, profile]));
    return {
      users: list.users.map((user) => ({
        id: user.id,
        email: user.email,
        created_at: user.created_at,
        last_sign_in_at: user.last_sign_in_at,
        full_name: profileById.get(user.id)?.full_name ?? null,
        approval_status: profileById.get(user.id)?.approval_status ?? null,
        approved_at: profileById.get(user.id)?.approved_at ?? null,
        roles:
          roles.data?.filter((role) => role.user_id === user.id).map((role) => role.role) ?? [],
      })),
      nextPage: list.nextPage,
    };
  }),
);
