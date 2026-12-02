import { createClient } from "npm:@supabase/supabase-js@2.105.1";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function endpoint<T>(
  schema: { parse: (input: unknown) => T },
  run: (input: T, context: Awaited<ReturnType<typeof authenticate>>) => Promise<unknown>,
) {
  return async (request: Request) => {
    const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return json({ error: "Método não permitido" }, 405);
    try {
      const context = await authenticate(request);
      const payload = await readPayload(request);
      let input: T;
      try {
        input = schema.parse(payload);
      } catch {
        throw new HttpError(400, "Dados inválidos");
      }
      return json(await run(input, context));
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      return json({ error: "Não foi possível processar a solicitação" }, 500);
    }
  };
}

async function readPayload(request: Request): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    throw new HttpError(415, "Envie dados em JSON");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "Dados ausentes");
  const bytes = new Uint8Array(4096);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > bytes.length) {
        await reader.cancel();
        throw new HttpError(413, "Dados acima do limite");
      }
      bytes.set(value, size);
      size += value.length;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "JSON inválido");
  }
}

async function authenticate(request: Request) {
  const authorization = request.headers.get("authorization");
  const token = /^Bearer (\S+)$/i.exec(authorization ?? "")?.[1];
  if (!token) throw new HttpError(401, "Sessão inválida");
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!url || !key) throw new HttpError(503, "Autenticação indisponível");
  const userClient = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await userClient.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Sessão inválida");
  const callerId = data.user.id;
  const { data: active, error: accessError } = await userClient.rpc("is_operational_user");
  if (accessError) throw new HttpError(503, "Não foi possível verificar o acesso");
  if (active !== true) throw new HttpError(403, "Acesso indisponível");
  return { userClient, callerId };
}

export function serviceClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new HttpError(503, "Serviço indisponível");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function checkDatabaseError(error: { code: string } | null) {
  if (!error) return;
  if (error.code === "42501")
    throw new HttpError(403, "Permissão ou verificação em duas etapas insuficiente");
  if (error.code === "22023") throw new HttpError(400, "Operação indisponível para este usuário");
  if (error.code === "P0002") throw new HttpError(404, "Registro indisponível");
  throw new HttpError(500, "Não foi possível concluir a operação");
}
