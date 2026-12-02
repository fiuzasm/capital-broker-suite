/* Keep this module byte-identical in both integration applications. */
export const paths = {
  activation: "/functions/v1/subscriber-integration/activations",
  policy: "/functions/v1/subscriber-integration/contact-policy",
  receipt: "/functions/v1/subscriber-integration/receipts",
} as const;
export const version = "1.0";
export const purpose = "subscriber_commercial_outreach";
export const bodyLimit = 8192;
export const channels = ["email", "phone", "whatsapp"] as const;
export type Channel = (typeof channels)[number];
export type Environment = "local" | "staging" | "production";
export type Source = {
  system: "fcc_imob";
  organization_id: string;
  subscription_id: string;
  responsible_id: string;
};
export type Sharing = {
  purpose: typeof purpose;
  notice_version: string;
  evidence_id: string;
  revision: number;
};
type Envelope = {
  schema_version: typeof version;
  event_id: string;
  activation_id: string;
  source: Source;
  sharing: Sharing;
};
export type Activation = Envelope & {
  type: "subscriber.activated.v1";
  activated_at: string;
  subscriber_kind: "individual" | "agency";
  organization?: { display_name: string; city?: string; state?: string };
  contact: { display_name: string; email?: string; phone?: string; allowed_channels: Channel[] };
};
export type Policy = Envelope & {
  type: "subscriber.contact_policy.changed.v1";
  allowed_channels: Channel[];
  suppressed: boolean;
};
export type Event = Activation | Policy;
export type Receipt = {
  schema_version: typeof version;
  event_id: string;
  activation_id: string;
  commercial_lead_id: string | null;
  received_at: string;
  contact_policy_revision: number;
  state: "accepted" | "suppressed" | "awaiting_activation";
};

export const isUuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= max &&
  value === value.trim() &&
  !Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
const email = (value: unknown) => isText(value, 254) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const phone = (value: unknown) => isText(value, 16) && /^\+[1-9][0-9]{7,14}$/.test(value);
const utc = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(value) &&
  Number.isFinite(Date.parse(value));
const revision = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 2147483647;

function shape(
  value: unknown,
  required: string[],
  optional: string[] = [],
): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return (
    required.every((key) => keys.includes(key)) &&
    keys.every((key) => required.includes(key) || optional.includes(key))
  );
}

export function validChannels(value: unknown): value is Channel[] {
  return (
    Array.isArray(value) &&
    new Set(value).size === value.length &&
    value.every((entry) => channels.includes(entry))
  );
}

export function parseEvent(value: unknown): Event | null {
  const common = ["schema_version", "type", "event_id", "activation_id", "source", "sharing"];
  if (
    !shape(value, common, [
      "activated_at",
      "subscriber_kind",
      "organization",
      "contact",
      "allowed_channels",
      "suppressed",
    ])
  )
    return null;
  const { source, sharing } = value;
  if (
    value.schema_version !== version ||
    !isUuid(value.event_id) ||
    !isUuid(value.activation_id) ||
    !shape(source, ["system", "organization_id", "subscription_id", "responsible_id"]) ||
    source.system !== "fcc_imob" ||
    !isUuid(source.organization_id) ||
    !isUuid(source.subscription_id) ||
    !isUuid(source.responsible_id) ||
    !shape(sharing, ["purpose", "notice_version", "evidence_id", "revision"]) ||
    sharing.purpose !== purpose ||
    !isText(sharing.notice_version, 48) ||
    !/^[a-z0-9._-]+$/.test(sharing.notice_version) ||
    !isUuid(sharing.evidence_id) ||
    !revision(sharing.revision)
  )
    return null;
  if (value.type === "subscriber.contact_policy.changed.v1") {
    return shape(value, [...common, "allowed_channels", "suppressed"]) &&
      validChannels(value.allowed_channels) &&
      typeof value.suppressed === "boolean" &&
      value.suppressed === (value.allowed_channels.length === 0)
      ? (value as unknown as Policy)
      : null;
  }
  if (
    value.type !== "subscriber.activated.v1" ||
    !shape(value, [...common, "activated_at", "subscriber_kind", "contact"], ["organization"]) ||
    !utc(value.activated_at) ||
    (value.subscriber_kind !== "individual" && value.subscriber_kind !== "agency")
  )
    return null;
  if (value.organization !== undefined) {
    const org = value.organization;
    if (
      !shape(org, ["display_name"], ["city", "state"]) ||
      !isText(org.display_name, 120) ||
      (org.city !== undefined && !isText(org.city, 80)) ||
      (org.state !== undefined && (!isText(org.state, 2) || !/^[A-Z]{2}$/.test(org.state)))
    )
      return null;
  }
  if (value.subscriber_kind === "agency" && value.organization === undefined) return null;
  const contact = value.contact;
  if (
    !shape(contact, ["display_name", "allowed_channels"], ["email", "phone"]) ||
    !isText(contact.display_name, 160) ||
    !validChannels(contact.allowed_channels) ||
    !contact.allowed_channels.length
  )
    return null;
  const hasEmail = contact.allowed_channels.includes("email");
  const hasPhone =
    contact.allowed_channels.includes("phone") || contact.allowed_channels.includes("whatsapp");
  if (
    (hasEmail ? !email(contact.email) : contact.email !== undefined) ||
    (hasPhone ? !phone(contact.phone) : contact.phone !== undefined)
  )
    return null;
  return value as unknown as Activation;
}

export function parseLookup(value: unknown) {
  return shape(value, ["schema_version", "organization_id", "event_id"]) &&
    value.schema_version === version &&
    isUuid(value.organization_id) &&
    isUuid(value.event_id)
    ? { organization_id: value.organization_id, event_id: value.event_id }
    : null;
}

export function parseReceipt(value: unknown): Receipt | null {
  if (
    !shape(value, [
      "schema_version",
      "event_id",
      "activation_id",
      "commercial_lead_id",
      "received_at",
      "contact_policy_revision",
      "state",
    ]) ||
    value.schema_version !== version ||
    !isUuid(value.event_id) ||
    !isUuid(value.activation_id) ||
    (value.commercial_lead_id !== null && !isUuid(value.commercial_lead_id)) ||
    !utc(value.received_at) ||
    !revision(value.contact_policy_revision) ||
    !["accepted", "suppressed", "awaiting_activation"].includes(String(value.state))
  )
    return null;
  return value as unknown as Receipt;
}

const hex = (value: ArrayBuffer) =>
  Array.from(new Uint8Array(value), (byte) => byte.toString(16).padStart(2, "0")).join("");
const encoder = new TextEncoder();
export const bodyBytes = (body: string) => encoder.encode(body);

function bytesBuffer(bytes: Uint8Array): ArrayBuffer {
  return Uint8Array.from(bytes).buffer;
}

export async function digest(bytes: Uint8Array) {
  return hex(await crypto.subtle.digest("SHA-256", bytesBuffer(bytes)));
}

type Signature = {
  path: string;
  environment: Environment;
  timestamp: string;
  kid: string;
  eventId: string;
  bytes: Uint8Array;
};
async function signatureInput(request: Signature) {
  return encoder.encode(
    [
      "POST",
      request.path,
      version,
      request.environment,
      request.timestamp,
      request.kid,
      request.eventId,
      await digest(request.bytes),
    ].join("\n"),
  );
}

async function signingKey(secret: string, usage: "sign" | "verify") {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );
}

export async function sign(secret: string, request: Signature) {
  return hex(
    await crypto.subtle.sign(
      "HMAC",
      await signingKey(secret, "sign"),
      await signatureInput(request),
    ),
  );
}

export async function verify(secret: string, signature: string, request: Signature) {
  if (!/^[0-9a-f]{64}$/.test(signature)) return false;
  const bytes = Uint8Array.from(signature.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16));
  return crypto.subtle.verify(
    "HMAC",
    await signingKey(secret, "verify"),
    bytes,
    await signatureInput(request),
  );
}

export function isEnvironment(value: unknown): value is Environment {
  return value === "local" || value === "staging" || value === "production";
}
