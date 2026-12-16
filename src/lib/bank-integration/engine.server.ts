import { createHash } from "node:crypto";
import type { ZodType } from "zod";
import { history, type Bank } from "./contract";

export class BankError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const hash = (bytes: string | Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

type EngineOptions = {
  query?: Record<string, string>;
  json?: unknown;
  bytes?: Uint8Array;
  key?: string;
};

export async function engine<T>(path: string, schema: ZodType<T>, options: EngineOptions = {}) {
  const origin = process.env.FCC_BANK_ENGINE_ORIGIN;
  const secret = process.env.FCC_BANK_ENGINE_KEY;
  if (!origin || !secret || secret.length < 32 || secret === process.env.FCC_BANK_WEBHOOK_SECRET)
    throw new BankError(503, "Motor bancário indisponível.");
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.origin !== origin)
    throw new BankError(503, "Origem HTTPS do motor indisponível.");
  url.pathname = "/api/v1" + path;
  url.search = new URLSearchParams(options.query).toString();
  const body = options.bytes
    ? Buffer.from(options.bytes)
    : options.json !== undefined
      ? JSON.stringify(options.json)
      : undefined;
  const headers = new Headers({ "x-api-key": secret, accept: "application/json" });
  if (body !== undefined)
    headers.set("content-type", options.bytes ? "application/octet-stream" : "application/json");
  if (options.key) headers.set("idempotency-key", options.key);
  let response: Response;
  try {
    response = await fetch(url, {
      method: body === undefined ? "GET" : "POST",
      headers,
      body,
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
      redirect: "error",
    });
  } catch {
    throw new BankError(503, "Motor bancário temporariamente indisponível.");
  }
  if (!response.ok) {
    const known = [404, 409, 413, 415, 422].includes(response.status);
    throw new BankError(
      known ? response.status : 503,
      known
        ? "O motor bancário recusou a operação. Confira os dados e o inventário."
        : "Motor bancário temporariamente indisponível.",
    );
  }
  const result = schema.safeParse(await response.json());
  if (!result.success) throw new BankError(502, "Resposta incompatível do motor bancário.");
  return result.data;
}

export function historyPage(institution: Bank, proposal: string, page = 1, size = 50) {
  return engine("/proposals/" + encodeURIComponent(proposal) + "/history", history, {
    query: { platform: institution, page: String(page), page_size: String(size) },
  });
}
