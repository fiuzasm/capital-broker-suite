export const PORTAL = "/portal-externo";
export const SOURCE = "/api/identity";
export const PROTOCOL = "1.0";
export const PURPOSE = "integrated_portal_access";
export const RECENT_SECONDS = 600;
export const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const SECRET = /^[A-Za-z0-9_-]{43}$/;
export const REVISION = /^[1-9][0-9]{0,17}$/;
export const ALLOWED_ROLES = ["org_admin", "manager", "broker"] as const;
export type PortalRole = (typeof ALLOWED_ROLES)[number];

export interface Scope {
  sub: string;
  org: string;
  sid: string;
  revision: string;
}

export interface Claims extends Scope {
  role: PortalRole;
  name: string;
  organization: string;
  authenticated_at: number;
}

export function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("invalid_object");
  return value as Record<string, unknown>;
}

export function field(value: unknown, pattern: RegExp): string {
  if (typeof value !== "string" || !pattern.test(value)) throw new Error("invalid_field");
  return value;
}

export function exact(value: Record<string, unknown>, keys: string[]) {
  if (Object.keys(value).length !== keys.length || keys.some((key) => !Object.hasOwn(value, key))) {
    throw new Error("invalid_fields");
  }
}

export function scopeOf(value: Record<string, unknown>): Scope {
  return {
    sub: field(value.sub, UUID),
    org: field(value.org, UUID),
    sid: field(value.sid, UUID),
    revision: field(value.revision, REVISION),
  };
}

export function claimsOf(value: unknown): Claims {
  const row = asRecord(value);
  const scope = scopeOf(row);
  const role = ALLOWED_ROLES.find((candidate) => candidate === row.role);
  const time = row.authenticated_at;
  if (!role || typeof time !== "number" || !Number.isSafeInteger(time) || time <= 0) {
    throw new Error("invalid_claims");
  }
  return {
    ...scope,
    role,
    authenticated_at: time,
    name: field(row.name, /^[^\p{Cc}]{1,160}$/u),
    organization: field(row.organization, /^[^\p{Cc}]{1,120}$/u),
  };
}

export function configuredOrigin(raw: string | undefined, test: boolean): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (raw !== url.origin) return null;
    if (
      url.protocol === "https:" ||
      (test && url.protocol === "http:" && url.hostname === "127.0.0.1")
    ) {
      return url.origin;
    }
  } catch {
    /* Configuration remains disabled. */
  }
  return null;
}

export async function readSmallBody(request: Request, mime: string, limit = 4096): Promise<string> {
  if (request.headers.get("content-type")?.split(";", 1)[0] !== mime || !request.body) {
    throw new Error("invalid_content_type");
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let length = 0;
  let value = "";
  try {
    while (true) {
      const { done, value: chunk } = await reader.read();
      if (done) return value + decoder.decode();
      length += chunk.byteLength;
      if (length > limit) throw new Error("body_too_large");
      value += decoder.decode(chunk, { stream: true });
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}
