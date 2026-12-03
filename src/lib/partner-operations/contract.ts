import { z } from "zod";

export const opportunityStates = [
  "requested",
  "analysis",
  "proposal",
  "approved",
  "contracted",
  "disbursed",
  "revenue_recognized",
  "revenue_received",
  "cancelled",
  "revenue_reversed",
] as const;
export const commissionStates = [
  "estimated",
  "recognized",
  "awaiting_condition",
  "payable",
  "payment_review",
  "paid",
  "disputed",
  "cancelled",
  "reversed",
] as const;
export const products = ["home_equity", "real_estate_purchase_financing"] as const;
const uuid = z.string().uuid();
const money = z.string().regex(/^\d{1,13}(?:\.\d{1,2})?$/);
const timestamp = z.string().datetime({ offset: true });

export const referral = z
  .object({
    case_reference: uuid,
    product: z.enum(products),
    requested_amount: money,
    origin: z.enum(["partner_portal", "fcc_imob"]),
    site_reference: uuid.optional(),
    property_reference: uuid.optional(),
    campaign_reference: uuid.optional(),
    simulation_reference: uuid.optional(),
    request_reference: uuid.optional(),
  })
  .strict();

export const projection = z.union([
  z
    .object({
      version: z.literal(1),
      scope: z.literal("opportunities"),
      items: z
        .array(
          z
            .object({
              id: uuid,
              product: z.enum(products),
              created_at: timestamp,
              origin: z.enum(["partner_portal", "fcc_imob"]),
              state: z.enum(opportunityStates),
            })
            .strict(),
        )
        .max(25),
    })
    .strict(),
  z
    .object({
      version: z.literal(1),
      scope: z.literal("statement"),
      items: z
        .array(
          z
            .object({
              id: uuid,
              product: z.enum(products),
              created_at: timestamp,
              state: z.enum(commissionStates),
              amount: money,
              currency: z.literal("BRL"),
              recognized_at: timestamp.nullable(),
              statement: z.array(
                z
                  .object({
                    state: z.enum(commissionStates),
                    at: timestamp,
                    amount: money,
                  })
                  .strict(),
              ),
            })
            .strict(),
        )
        .max(25),
    })
    .strict(),
]);
export type PartnerProjection = z.infer<typeof projection>;
