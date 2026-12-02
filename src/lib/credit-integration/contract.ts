import { z } from "zod";

export const PRODUCT = "real_estate_purchase_financing";
export const ENGINE = "purchase-fixed-v1";
export const NOTICE = "purchase-sharing-v1";
export const SHARING_TEXT =
  "Autorizo o compartilhamento do meu nome, e-mail e dados desta simulação com a Ferreira Costa Capital para atendimento sobre financiamento de aquisição.";
export const CREDIT_STATES = [
  "received",
  "in_service",
  "qualifying",
  "qualified",
  "not_interested",
  "closed",
  "formalization_pending",
  "withdrawn",
] as const;
export const ORIGINS = ["site_property", "site_financing", "showcase", "panel"] as const;
export const MAX_ENVELOPE = 12_288;
export const REPLAY_WINDOW_SECONDS = 90;
export const CACHE_SECONDS = 900;
export const API = "/integrations/fcc-imob/v1";

const cents = z.number().int().min(0).max(10_000_000_000_000);
const term = z.number().int().min(1).max(480);
const system = z.enum(["SAC", "PRICE"]);
const timestamp = z.string().datetime();
const uuid = z.string().uuid();
const label = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[^<>\p{Cc}]+$/u);

export const parameterTerms = z
  .object({
    annual_rate_percent: z.number().min(0).max(60),
    term_months: z.array(term).min(1).max(12),
    systems: z.array(system).min(1).max(2),
    max_ltv_basis_points: z.number().int().min(1).max(10000),
    min_principal_cents: cents,
    max_principal_cents: cents,
    mip_monthly_percent: z.number().min(0).max(1),
    dfi_property_monthly_percent: z.number().min(0).max(1),
    monthly_fee_cents: cents.max(1_000_000),
    upfront_fee_cents: cents.max(100_000_000),
    grace_months: z.literal(0),
    indexer: z.literal("none"),
  })
  .strict()
  .refine(
    (v) =>
      v.min_principal_cents <= v.max_principal_cents &&
      v.term_months.every((t, i) => i === 0 || t > v.term_months[i - 1]) &&
      new Set(v.systems).size === v.systems.length,
  );

export const parameter = z
  .object({
    id: uuid,
    product: z.literal(PRODUCT),
    institution_id: uuid.nullable(),
    version: z.number().int().positive(),
    status: z.enum(["published", "revoked"]),
    valid_from: timestamp,
    valid_until: timestamp,
    engine: z.literal(ENGINE),
    source: label,
    published_at: timestamp,
    terms: parameterTerms,
  })
  .strict()
  .refine((v) => Date.parse(v.valid_from) < Date.parse(v.valid_until));

export const catalog = z.array(z.object({ code: z.literal(PRODUCT), label }).strict()).max(1);
export const parameterSnapshot = z
  .object({
    versions: z.array(parameter).max(500),
    events: z
      .array(
        z
          .object({
            type: z.enum(["credit.parameters.published.v1", "credit.parameters.revoked.v1"]),
            parameter_id: uuid,
            version: z.number().int().positive(),
            occurred_at: timestamp,
          })
          .strict(),
      )
      .max(1000)
      .optional(),
  })
  .strict();

const result = z
  .object({
    version_id: uuid,
    engine: z.literal(ENGINE),
    system,
    calculated_at: timestamp,
    valid_until: timestamp,
    term_months: term,
    first_cents: z.number().int().nonnegative(),
    last_cents: z.number().int().nonnegative(),
    total_cents: z.number().int().nonnegative(),
  })
  .strict();

export const opportunity = z
  .object({
    type: z.literal("credit.opportunity.submitted.v1"),
    event_id: uuid,
    source_opportunity_id: uuid,
    simulation_id: uuid,
    product: z.literal(PRODUCT),
    organization_id: uuid,
    organization: label,
    origin: z.enum(ORIGINS),
    property_id: uuid.nullable(),
    site_id: uuid.nullable(),
    broker_id: uuid.nullable(),
    property_type: label.nullable(),
    location: label.nullable(),
    requested_term_months: term.nullable(),
    interested: z.object({ name: label, email: z.string().max(160).email() }).strict(),
    property_cents: cents.min(1),
    down_cents: cents,
    requested_cents: cents.min(1),
    estimate: result.nullable(),
    sharing: z.object({ version: z.literal(NOTICE), granted_at: timestamp }).strict(),
  })
  .strict()
  .refine(
    (v) =>
      v.property_cents - v.down_cents === v.requested_cents &&
      v.sharing.granted_at <= new Date(Date.now() + REPLAY_WINDOW_SECONDS * 1000).toISOString(),
  );

export const withdrawal = z
  .object({
    type: z.literal("credit.sharing.withdrawn.v1"),
    event_id: uuid,
    source_opportunity_id: uuid,
    organization_id: uuid,
  })
  .strict();

export const receipt = z
  .object({
    id: uuid,
    source_opportunity_id: uuid,
    organization_id: uuid,
    revision: z.number().int().positive(),
    status: z.enum(CREDIT_STATES),
    updated_at: timestamp,
    assigned: z.boolean(),
  })
  .strict();

export const changes = z
  .object({
    items: z
      .array(
        z
          .object({
            cursor: z.string().regex(/^[1-9]\d{0,17}$/),
            type: z.enum([
              "credit.opportunity.received.v1",
              "credit.opportunity.status_changed.v1",
              "credit.opportunity.assignment_changed.v1",
              "credit.opportunity.formalization_requested.v1",
              "credit.sharing.withdrawn.v1",
            ]),
            receipt,
          })
          .strict(),
      )
      .max(100),
    next: z.string().regex(/^(0|[1-9]\d{0,17})$/),
  })
  .strict();

export type Parameters = z.infer<typeof parameter>;
export type Opportunity = z.infer<typeof opportunity>;

export function allowedPilot(organization: string) {
  return (
    process.env.CREDIT_FINANCE_PRODUCTS?.split(",").includes(PRODUCT) === true &&
    process.env.CREDIT_FINANCE_ORGANIZATIONS?.split(",").includes(organization) === true
  );
}

export function financeFlag(name: string) {
  return process.env[`CREDIT_FINANCE_${name}_ENABLED`] === "true";
}
