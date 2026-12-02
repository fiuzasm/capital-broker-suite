import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  allowedPilot,
  API,
  CREDIT_STATES,
  financeFlag,
  opportunity,
  ORIGINS,
  parameter,
  PRODUCT,
  withdrawal,
} from "./contract";
import { financeConfig, readFinanceBody, verifyRequest } from "./protocol";

const uuid = z.string().uuid();
const headers = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const response = (content: unknown, status = 200) => Response.json(content, { status, headers });

export async function financeRpc(name: string, args: Record<string, unknown> = {}) {
  const { data, error } = await (supabaseAdmin as SupabaseClient).rpc(name, args);
  if (error) throw new Error(error.code);
  return data;
}

export async function financeRequest(req: Request) {
  const config = financeConfig();
  if (!config) return response({ error: "unavailable" }, 404);
  const url = new URL(req.url);
  const path = url.pathname.slice(API.length);
  const productEnabled = process.env.CREDIT_FINANCE_PRODUCTS?.split(",").includes(PRODUCT);
  if (!productEnabled) return response({ error: "unavailable" }, 404);
  try {
    const bytes = await readFinanceBody(req);
    if (!bytes) return response({ error: "limit" }, 413);
    const verified = verifyRequest(config, req, bytes);
    if (!verified) return response({ error: "authentication" }, 401);
    const admission = await financeRpc("credit_finance_admit", {
      p_issuer: config.issuer,
      p_nonce: verified.nonce,
    });
    if (admission !== "ok") return response({ error: admission }, admission === "rate" ? 429 : 409);
    if (
      req.method === "POST" &&
      path === "/opportunities" &&
      !url.search &&
      financeFlag("RECEPTION")
    ) {
      if (req.headers.get("content-type") !== "application/json")
        return response({ error: "content_type" }, 415);
      let raw: unknown;
      try {
        raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      } catch {
        return response({ error: "payload" }, 400);
      }
      const parsed = z.union([opportunity, withdrawal]).safeParse(raw);
      if (!parsed.success) return response({ error: "payload" }, 400);
      if (
        parsed.data.type !== "credit.sharing.withdrawn.v1" &&
        !allowedPilot(parsed.data.organization_id)
      )
        return response({ error: "scope" }, 403);
      const value = await financeRpc("credit_finance_receive", {
        p_issuer: config.issuer,
        p_body: parsed.data,
        // The signature covers wire bytes. The inbox compares the validated event in
        // schema order, so serializing it again preserves its idempotent identity.
        p_hash: createHash("sha256").update(JSON.stringify(parsed.data)).digest("hex"),
      });
      return response(value, value?.error === "conflict" ? 409 : 200);
    }
    if (req.method !== "GET" || bytes.length) return response({ error: "unavailable" }, 404);
    if (path === "/products" && !url.search && financeFlag("CATALOG"))
      return response(await financeRpc("credit_finance_catalog"));
    if (
      path === `/products/${PRODUCT}/simulation-parameters` &&
      !url.search &&
      financeFlag("PARAMETERS")
    )
      return response(await financeRpc("credit_finance_parameters"));
    if (path === "/changes" && financeFlag("STATUS")) {
      const cursor = url.searchParams.get("after") ?? "0";
      if (!/^(0|[1-9]\d{0,17})$/.test(cursor)) return response({ error: "cursor" }, 400);
      const orgs = (process.env.CREDIT_FINANCE_ORGANIZATIONS ?? "")
        .split(",")
        .filter((org) => uuid.safeParse(org).success);
      return response(
        await financeRpc("credit_finance_changes", {
          p_issuer: config.issuer,
          p_after: cursor,
          p_orgs: orgs,
        }),
      );
    }
    if (path.startsWith("/opportunities/") && financeFlag("STATUS")) {
      const id = path.slice("/opportunities/".length);
      const org = url.searchParams.get("organization");
      if (!uuid.safeParse(id).success || !org || !uuid.safeParse(org).success || !allowedPilot(org))
        return response({ error: "unavailable" }, 404);
      const value = await financeRpc("credit_finance_read", {
        p_issuer: config.issuer,
        p_root: id,
        p_org: org,
      });
      return value ? response(value) : response({ error: "unavailable" }, 404);
    }
    return response({ error: "unavailable" }, 404);
  } catch {
    return response({ error: "unavailable" }, 503);
  }
}

const operatorAction = z
  .object({
    id: uuid,
    revision: z.number().int().positive(),
    state: z.enum(CREDIT_STATES),
    assign: z.boolean(),
    evidence: z.string().trim().min(8).max(160).optional(),
  })
  .strict();

const parameterAction = z
  .object({
    step: z.enum(["draft", "validate", "publish", "revoke"]),
    id: uuid.optional(),
    evidence: z.string().trim().min(8).max(160).optional(),
    draft: z.unknown().optional(),
  })
  .strict();

export async function financeOperation(req: Request) {
  const path = new URL(req.url).pathname;
  const required = path === "/api/credit-operation/parameters" ? "PARAMETERS" : "MONITORING";
  if (!financeFlag(required) || req.headers.get("content-type") !== "application/json")
    return response({ error: "unavailable" }, 404);
  const token = req.headers.get("authorization")?.match(/^Bearer ([\w.-]+)$/)?.[1];
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !key || token.length > 4096)
    return response({ error: "authentication" }, 401);
  const client = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    const bytes = await readFinanceBody(req);
    if (!bytes) return response({ error: "limit" }, 413);
    let raw: unknown;
    try {
      raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      return response({ error: "payload" }, 400);
    }
    const { data: identity, error: authError } = await client.auth.getClaims(token);
    if (authError || identity?.claims.aal !== "aal2")
      return response({ error: "authentication" }, 403);
    const actor = identity.claims.sub;
    if (path === "/api/credit-operation/list") {
      const filters = z
        .object({
          search: z.string().max(160),
          status: z.enum(CREDIT_STATES).nullable(),
          id: uuid.nullable(),
          page: z.number().int().min(1).max(10000).optional(),
          origin: z.enum(ORIGINS).nullable().optional(),
          product: z.literal(PRODUCT).nullable().optional(),
          organization: z.string().max(160).optional(),
          broker: uuid.nullable().optional(),
        })
        .strict()
        .safeParse(raw);
      if (!filters.success) return response({ error: "payload" }, 400);
      const { search, status, id, page, origin, product, organization, broker } = filters.data;
      if (page !== undefined) {
        if (id) return response({ error: "payload" }, 400);
        return response(
          await financeRpc("credit_finance_queue_page", {
            p_actor: actor,
            p_search: search,
            p_status: status,
            p_origin: origin ?? null,
            p_product: product ?? null,
            p_organization: organization ?? null,
            p_broker: broker ?? null,
            p_page: page,
          }),
        );
      }
      return response(
        await financeRpc("credit_finance_queue", {
          p_actor: actor,
          p_search: search,
          p_status: status,
          p_id: id,
        }),
      );
    }
    if (path === "/api/credit-operation/parameters") {
      const action = parameterAction.safeParse(raw);
      if (!action.success) return response({ error: "payload" }, 400);
      const { step, id, draft, evidence } = action.data;
      const candidate = parameter.safeParse({
        ...(draft as object),
        id: "00000000-0000-4000-8000-000000000001",
        status: "published",
        published_at: new Date().toISOString(),
      });
      if (step === "draft" ? !candidate.success : !id) return response({ error: "payload" }, 400);
      const value = await financeRpc("credit_finance_parameter_step", {
        p_actor: actor,
        p_id: id ?? null,
        p_step: step,
        p_evidence: evidence ?? null,
        p_draft: candidate.success ? candidate.data : null,
      });
      return response({ id: value });
    }
    if (path !== "/api/credit-operation/update") return response({ error: "unavailable" }, 404);
    const action = operatorAction.safeParse(raw);
    if (!action.success) return response({ error: "payload" }, 400);
    const value = action.data;
    if (
      value.state === "formalization_pending" &&
      (!financeFlag("FORMALIZATION") || (!value.assign && !value.evidence))
    )
      return response({ error: "unavailable" }, 403);
    const updated = await financeRpc("credit_finance_operate", {
      p_actor: actor,
      p_id: value.id,
      p_revision: value.revision,
      p_status: value.state,
      p_assign: value.assign,
      p_authorization: value.assign ? null : (value.evidence ?? null),
    });
    return response(updated);
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    return response(
      { error: "operation" },
      code === "42501" ? 403 : /^(22023|23505|23514|23P01|PT409)$/.test(code) ? 409 : 503,
    );
  }
}
