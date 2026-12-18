import { bankSpan } from "./timing.server";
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
  const accessId = process.env.FCC_BANK_CF_ACCESS_CLIENT_ID;
  const accessSecret = process.env.FCC_BANK_CF_ACCESS_CLIENT_SECRET;
  if (process.env.VERCEL === "1" || accessId || accessSecret) {
    if (!accessId || !accessSecret || accessSecret === secret)
      throw new BankError(503, "Credencial de acesso ao motor bancário indisponível.");
    headers.set("CF-Access-Client-Id", accessId);
    headers.set("CF-Access-Client-Secret", accessSecret);
  }
  if (body !== undefined)
    headers.set("content-type", options.bytes ? "application/octet-stream" : "application/json");
  if (options.key) headers.set("idempotency-key", options.key);
  let response: Response;
  try {
    response = await bankSpan("engine", () =>
      fetch(url, {
        method: body === undefined ? "GET" : "POST",
        headers,
        body,
        signal: AbortSignal.timeout(15000),
        cache: "no-store",
        redirect: "error",
      }),
    );
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError")
      throw new BankError(504, "O motor bancário excedeu o prazo de resposta.");
    throw new BankError(503, "Motor bancário temporariamente indisponível.");
  }
  if (response.status === 429)
    throw new BankError(429, "O motor atingiu o limite de chamadas. Tente novamente em instantes.");
  if (!response.ok) {
    if (path === "/proposals/cashme/sfi-drafts" && response.status === 409) {
      const reason = await response.json().catch(() => null);
      if (
        reason?.detail ===
        "Confira a operação CashMe existente na carteira antes de criar um rascunho."
      )
        throw new BankError(
          409,
          "A carteira CashMe já possui uma operação correspondente. Use a busca de propostas na ficha e confira o vínculo.",
        );
    }
    if (path === "/clients" && body && response.status === 409) {
      const reason = await response.json().catch(() => null);
      const conflicts = [
        "Confira o titular da pasta existente antes de vincular.",
        "CPF associado a mais de um cadastro. Confira a pasta antes de vincular.",
        "Já existe um cadastro para esse CPF. A pasta ainda não está confirmada.",
        "O CPF já está ligado a um cadastro ou documento inventariado. Consulte as duplicidades.",
        "Há outro cadastro com o mesmo nome. Confira o CPF e confirme se é outra pessoa.",
      ];
      if (conflicts.includes(reason?.detail)) throw new BankError(409, reason.detail);
    }
    const known = [404, 409, 413, 415, 422].includes(response.status);
    throw new BankError(
      known ? response.status : 503,
      known
        ? "O motor bancário recusou a operação. Confira os dados e o inventário."
        : "Motor bancário temporariamente indisponível.",
    );
  }
  const result = await bankSpan("transform", async () => schema.safeParse(await response.json()));
  if (!result.success) throw new BankError(502, "Resposta incompatível do motor bancário.");
  return result.data;
}

export function historyPage(institution: Bank, proposal: string, page = 1, size = 50) {
  return engine("/proposals/" + encodeURIComponent(proposal) + "/history", history, {
    query: { platform: institution, page: String(page), page_size: String(size) },
  });
}
