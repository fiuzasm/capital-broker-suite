import { createHash } from "node:crypto";
import { z } from "zod";
import { financeConfig, readFinanceBody, verifyRequest } from "@/lib/credit-integration/protocol";
import { financeRpc } from "@/lib/credit-integration/service.server";
import { projection, referral } from "./contract";

const uuid = z.string().uuid();
const date = z.string().datetime({ offset: true });
const scope = z.object({ org: uuid, sub: uuid }).strict();
const pull = scope.extend({ statement: z.boolean(), before: date.optional() }).strict();
const submit = scope.extend({ event_id: uuid, referral }).strict();
const environment = () =>
  z.enum(["local", "staging", "production"]).parse(process.env.PARTNER_COMMERCIAL_ENVIRONMENT);

export function partnerPilot(org: string) {
  return process.env.PARTNER_COMMERCIAL_ORGANIZATIONS?.split(",").includes(org) === true;
}

export function partnerFlag(flag: "PROJECTIONS" | "STATEMENTS" | "REFERRALS") {
  return process.env[`PARTNER_COMMERCIAL_${flag}_ENABLED`] === "true";
}

export async function readPartner(org: string, sub: string, statement: boolean, before?: string) {
  if (!partnerPilot(org) || !partnerFlag(statement ? "STATEMENTS" : "PROJECTIONS")) return null;
  const data = await financeRpc("partner_external_projection", {
    p_environment: environment(),
    p_org: org,
    p_subject: sub,
    p_statement: statement,
    p_before: before ?? null,
  });
  return data == null ? null : projection.parse(data);
}

export async function readPartnerReceipt(org: string, sub: string, commission?: string) {
  if (!partnerPilot(org) || !partnerFlag("STATEMENTS")) return null;
  const data = await financeRpc("partner_payment_receipt_read", {
    p_environment: environment(),
    p_org: org,
    p_subject: sub,
    p_commission: commission ?? null,
  });
  return data;
}

export async function receiveReferral(
  org: string,
  sub: string,
  event: string,
  value: z.infer<typeof referral>,
) {
  if (!partnerPilot(org) || !partnerFlag("REFERRALS")) return null;
  return financeRpc("partner_receive_referral", {
    p_environment: environment(),
    p_org: org,
    p_subject: sub,
    p_event: event,
    p_data: value,
  });
}

const response = (body: object, status: number) =>
  Response.json(body, {
    status,
    headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  });

export async function partnerIntegration(request: Request, op: "projection" | "referral") {
  const config = financeConfig();
  if (
    !config ||
    (op === "referral"
      ? !partnerFlag("REFERRALS")
      : !partnerFlag("PROJECTIONS") && !partnerFlag("STATEMENTS"))
  )
    return response({ error: "unavailable" }, 404);
  if (request.headers.get("content-type") !== "application/json" || new URL(request.url).search)
    return response({ error: "payload" }, 400);
  try {
    const bytes = await readFinanceBody(request);
    if (!bytes || bytes.length > 4096) return response({ error: "limit" }, 413);
    const proof = verifyRequest(config, request, bytes);
    if (!proof) return response({ error: "authentication" }, 401);
    const admission = await financeRpc("credit_finance_admit", {
      p_issuer: config.issuer,
      p_nonce: proof.nonce,
    });
    if (admission !== "ok")
      return response({ error: "admission" }, admission === "rate" ? 429 : 409);
    let raw: unknown;
    try {
      raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      return response({ error: "payload" }, 400);
    }

    if (op === "referral") {
      const parsed = submit.safeParse(raw);
      if (!parsed.success || parsed.data.referral.origin !== "fcc_imob")
        return response({ error: "payload" }, 400);
      const { org, sub, event_id, referral: data } = parsed.data;
      const receipt = await receiveReferral(org, sub, event_id, data);
      return receipt ? response(receipt, 200) : response({ error: "unavailable" }, 404);
    }
    const parsed = pull.safeParse(raw);
    if (!parsed.success) return response({ error: "payload" }, 400);
    const { org, sub, statement, before } = parsed.data;
    const value = await readPartner(org, sub, statement, before);
    if (!value) return response({ error: "unavailable" }, 404);
    const tag = `"${createHash("sha256").update(JSON.stringify(value)).digest("hex")}"`;
    const headers = { "cache-control": "private, no-store", etag: tag };
    if (request.headers.get("if-none-match") === tag)
      return new Response(null, { status: 304, headers });
    return Response.json(value, { headers });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "42501") return response({ error: "unavailable" }, 404);
    if (code === "PT409") return response({ error: "event_conflict" }, 409);
    if (code === "22023") return response({ error: "payload" }, 400);
    return response({ error: "temporarily_unavailable" }, 503);
  }
}

export async function canRefer(org: string, sub: string) {
  if (!partnerPilot(org) || !partnerFlag("REFERRALS")) return false;
  return (
    (await financeRpc("partner_external_can_refer", {
      p_environment: environment(),
      p_org: org,
      p_subject: sub,
    })) === true
  );
}
