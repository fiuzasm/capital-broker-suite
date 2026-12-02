import { serviceClient } from "../_shared/http.ts";
import {
  bodyBytes,
  bodyLimit,
  digest,
  isEnvironment,
  isUuid,
  parseEvent,
  parseLookup,
  paths,
  verify,
} from "../_shared/subscriber-contract.ts";

type Scope = keyof typeof paths;
type Credential = {
  kid: string;
  bearer_sha256: string;
  hmac: string;
  scopes: Scope[];
  organizations: string[];
  not_before: string;
  not_after: string;
};

function configuredKey(kid: string): Credential | undefined {
  try {
    const credentials: Credential[] = JSON.parse(Deno.env.get("SUBSCRIBER_SERVICE_KEYS") || "[]");
    const now = Date.now();
    const matches = credentials.filter((entry) => entry.kid === kid);
    if (matches.length !== 1) return;
    const key = matches[0];
    if (
      Date.parse(key.not_before) <= now &&
      now < Date.parse(key.not_after) &&
      /^[a-f0-9]{64}$/.test(key.bearer_sha256) &&
      typeof key.hmac === "string" &&
      key.hmac.length >= 32 &&
      Array.isArray(key.scopes) &&
      Array.isArray(key.organizations) &&
      key.organizations.every(isUuid)
    )
      return key;
  } catch {
    // A malformed key ring keeps the receiver closed.
  }
}

function constantEqual(expected: string, actual: string) {
  if (expected.length !== actual.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index++) {
    difference |= expected.charCodeAt(index) ^ actual.charCodeAt(index);
  }
  return difference === 0;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (!value || typeof value !== "object") return JSON.stringify(value);
  const record = value as Record<string, unknown>;
  return (
    "{" +
    Object.keys(record)
      .sort()
      .map((key) => JSON.stringify(key) + ":" + canonical(record[key]))
      .join(",") +
    "}"
  );
}

const json = (status: number, body: unknown, headers: HeadersInit = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
const error = (status: number, code: string) => json(status, { code });

async function readBytes(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const output = new Uint8Array(bodyLimit);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return output.subarray(0, length);
      if (length + value.length > bodyLimit) {
        void reader.cancel().catch(() => {});
        return null;
      }
      output.set(value, length);
      length += value.length;
    }
  } finally {
    reader.releaseLock();
  }
}

Deno.serve(async (request) => {
  try {
    if (Deno.env.get("SUBSCRIBER_RECEIVER_ENABLED") !== "true") return error(503, "inactive");
    const expectedEnvironment = Deno.env.get("SUBSCRIBER_ENVIRONMENT");
    if (!isEnvironment(expectedEnvironment)) return error(503, "inactive");
    const pathname = new URL(request.url).pathname;
    const route = (Object.entries(paths) as [Scope, string][]).find(
      ([, path]) => pathname === path || pathname === path.slice("/functions/v1".length),
    );
    if (!route) return error(404, "unknown_route");
    if (request.method !== "POST") return error(405, "invalid_method");
    if (!/^application\/json(?:\s*;.*)?$/i.test(request.headers.get("content-type") || "")) {
      return error(415, "invalid_type");
    }

    const [scope, path] = route;
    const token = /^Bearer ([A-Za-z0-9._~-]{32,256})$/.exec(
      request.headers.get("authorization") || "",
    )?.[1];
    const kid = request.headers.get("x-subscriber-key-id") || "";
    const timestamp = request.headers.get("x-subscriber-timestamp") || "";
    const environment = request.headers.get("x-subscriber-environment");
    const eventId = request.headers.get("idempotency-key");
    const signature = request.headers.get("x-subscriber-signature") || "";
    if (
      !token ||
      !/^[a-zA-Z0-9_-]{1,48}$/.test(kid) ||
      !/^\d{10}$/.test(timestamp) ||
      Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 ||
      !isEnvironment(environment) ||
      !isUuid(eventId)
    ) {
      return error(401, "invalid_authentication");
    }
    const key = configuredKey(kid);
    if (!key || !constantEqual(key.bearer_sha256, await digest(bodyBytes(token)))) {
      return error(401, "invalid_authentication");
    }
    const bytes = await readBytes(request);
    if (!bytes) return error(413, "payload_too_large");
    if (
      !(await verify(key.hmac, signature, { path, environment, timestamp, kid, eventId, bytes }))
    ) {
      return error(401, "invalid_signature");
    }
    if (environment !== expectedEnvironment || !key.scopes.includes(scope))
      return error(403, "invalid_scope");

    let body: unknown;
    try {
      body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      return error(400, "invalid_json");
    }

    const lookup = scope === "receipt" ? parseLookup(body) : null;
    const event = scope !== "receipt" ? parseEvent(body) : null;
    const org = lookup?.organization_id ?? event?.source.organization_id;
    if (
      !org ||
      (lookup?.event_id ?? event?.event_id) !== eventId ||
      (scope === "activation" && event?.type !== "subscriber.activated.v1") ||
      (scope === "policy" && event?.type !== "subscriber.contact_policy.changed.v1")
    ) {
      return error(422, "invalid_contract");
    }
    if (!key.organizations.includes(org)) return error(403, "invalid_scope");

    const db = serviceClient();
    const allowed = await db.rpc("subscriber_allow_request", {
      _environment: environment,
      _issuer: "fcc_imob",
    });
    if (allowed.error) return error(503, "temporarily_unavailable");
    if (allowed.data !== true) return json(429, { code: "rate_limit" }, { "Retry-After": "60" });
    if (lookup) {
      const result = await db.rpc("subscriber_find_receipt", {
        _environment: environment,
        _organization_id: org,
        _event_id: eventId,
      });
      if (result.error) return error(503, "temporarily_unavailable");
      if (!result.data) return error(404, "receipt_not_found");
      return json(200, result.data);
    }

    const result = await db.rpc("subscriber_receive_event", {
      _environment: environment,
      _event: event,
      _hash: await digest(bodyBytes(canonical(event))),
    });
    if (result.error?.code === "23505") return error(409, "event_conflict");
    if (result.error?.code === "22023") return error(422, "invalid_contract");
    if (result.error || !result.data) return error(503, "temporarily_unavailable");
    return json(result.data.created ? 201 : 200, result.data.receipt);
  } catch {
    return error(503, "temporarily_unavailable");
  }
});
