import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { allowedPilot, financeFlag } from "./contract";
import { financeConfig, readFinanceBody } from "./protocol";
import { financeRpc } from "./service.server";

const uuid = z.string().uuid();
const when = z.string().datetime({ offset: true });
const label = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[^<>\p{Cc}]+$/u);
const formalRequest = z
  .object({
    schema_version: z.literal("1.1"),
    origin: z.literal("fcc_imob"),
    request_id: uuid,
    protocol: z.string().regex(/^IMB-\d{4}-\d{6,12}$/),
    product: z.literal("financiamento"),
    created_at: when,
    organization: z.object({ id: uuid, name: label }).strict(),
    broker: z.object({ id: uuid, name: label, creci: label.optional() }).strict(),
    consent: z
      .object({
        purpose: z.literal("credit_analysis_referral"),
        version: z.enum(["credito-fcc-v1", "credito-fcc-v2"]),
        granted_at: when,
      })
      .strict(),
    client: z
      .object({
        name: label,
        email: z.string().email().max(254).optional(),
        phone: label.optional(),
      })
      .strict(),
    property: z
      .object({ code: label, type: label, city: label.optional(), state: label.optional() })
      .strict()
      .optional(),
    simulation: z
      .object({ id: uuid, principal_cents: z.number().int().positive().max(10_000_000_000_000) })
      .strict()
      .optional(),
    source_opportunity_id: uuid.optional(),
  })
  .strict();

export async function receiveFormalCredit(req: Request) {
  const json = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "cache-control": "no-store" } });
  const config = financeConfig();
  const token = process.env.FCC_CRM_API_KEY;
  const secret = process.env.FCC_WEBHOOK_SECRET;
  if (
    !config ||
    !financeFlag("FORMALIZATION") ||
    !token ||
    !secret ||
    token.length < 32 ||
    secret.length < 32 ||
    token === secret
  )
    return json({ error: "unavailable" }, 404);

  const auth = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + token);
  const stamp = req.headers.get("x-fcc-timestamp") ?? "";
  const sig = req.headers.get("x-fcc-signature") ?? "";
  if (
    auth.length !== expected.length ||
    !timingSafeEqual(auth, expected) ||
    !/^\d{10}$/.test(stamp) ||
    Math.abs(Date.now() / 1000 - Number(stamp)) > 90 ||
    !/^sha256=[0-9a-f]{64}$/.test(sig)
  )
    return json({ error: "authentication" }, 401);

  try {
    const bytes = await readFinanceBody(req);
    if (!bytes) return json({ error: "limit" }, 413);
    const digest = createHmac("sha256", secret)
      .update(stamp + ".")
      .update(bytes)
      .digest();
    if (!timingSafeEqual(digest, Buffer.from(sig.slice(7), "hex")))
      return json({ error: "authentication" }, 401);
    let raw: unknown;
    try {
      raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      return json({ error: "payload" }, 400);
    }
    const parsed = formalRequest.safeParse(raw);
    if (
      !parsed.success ||
      parsed.data.request_id !== req.headers.get("idempotency-key") ||
      !allowedPilot(parsed.data.organization.id)
    )
      return json({ error: "payload" }, 400);
    const received = await financeRpc("credit_finance_receive_formal", {
      p_issuer: config.issuer,
      p_body: parsed.data,
      p_hash: createHash("sha256").update(bytes).digest("hex"),
    });
    return json(received, received.error ? 409 : 200);
  } catch {
    return json({ error: "unavailable" }, 503);
  }
}
