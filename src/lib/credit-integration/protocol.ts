import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { MAX_ENVELOPE, REPLAY_WINDOW_SECONDS } from "./contract";

const secretFormat = /^[A-Za-z0-9_-]{43}$/;
const nonceFormat = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const digest = (body: Uint8Array | string) => createHash("sha256").update(body).digest("hex");

function origin(raw: string | undefined) {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const loopback =
      process.env.CREDIT_FINANCE_ENVIRONMENT === "test" &&
      url.hostname === "127.0.0.1" &&
      url.protocol === "http:";
    return url.origin === raw && (url.protocol === "https:" || loopback) ? raw : null;
  } catch {
    return null;
  }
}

export function financeConfig() {
  const issuer = origin(process.env.CREDIT_FINANCE_ISSUER);
  const audience = origin(process.env.CREDIT_FINANCE_AUDIENCE);
  const secret = process.env.CREDIT_FINANCE_SIGNING_KEY;
  if (!issuer || !audience || issuer === audience || !secret || !secretFormat.test(secret))
    return null;
  if (
    [
      process.env.IDENTITY_ISSUER_SERVICE_TOKEN,
      process.env.IDENTITY_REVOCATION_SERVICE_TOKEN,
      process.env.SUBSCRIBER_SERVICE_TOKEN,
      process.env.FCC_CRM_API_KEY,
      process.env.FCC_WEBHOOK_SECRET,
    ].includes(secret)
  )
    return null;
  return { issuer, audience, secret };
}

type Config = NonNullable<ReturnType<typeof financeConfig>>;
function signature(
  config: Config,
  method: string,
  path: string,
  timestamp: string,
  nonce: string,
  hash: string,
) {
  const message = [
    "credit-finance.v1",
    config.issuer,
    config.audience,
    method,
    path,
    timestamp,
    nonce,
    hash,
  ].join("\n");
  return createHmac("sha256", config.secret).update(message).digest("hex");
}

export function signedHeaders(config: Config, method: string, path: string, body: string) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = randomUUID();
  return {
    "content-type": "application/json",
    "x-credit-timestamp": timestamp,
    "x-credit-nonce": nonce,
    "x-credit-signature": signature(config, method, path, timestamp, nonce, digest(body)),
  };
}

export function verifyRequest(config: Config, req: Request, bytes: Uint8Array) {
  const timestamp = req.headers.get("x-credit-timestamp") ?? "";
  const nonce = req.headers.get("x-credit-nonce") ?? "";
  const provided = req.headers.get("x-credit-signature") ?? "";
  if (
    !/^\d{10}$/.test(timestamp) ||
    Math.abs(Date.now() / 1000 - Number(timestamp)) > REPLAY_WINDOW_SECONDS ||
    !nonceFormat.test(nonce) ||
    !/^[a-f0-9]{64}$/.test(provided)
  )
    return null;
  const url = new URL(req.url);
  const hash = digest(bytes);
  const expected = signature(config, req.method, url.pathname + url.search, timestamp, nonce, hash);
  return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(provided, "hex"))
    ? { nonce, hash }
    : null;
}

export async function readFinanceBody(req: Pick<Request, "body">, limit = MAX_ENVELOPE) {
  const reader = req.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, length);
}
