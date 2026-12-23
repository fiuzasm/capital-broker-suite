import { z } from "zod";
import { bank, proposalId } from "./contract";

const institution = { institution: bank };
const operation = { ...institution, proposal: proposalId };
export const selection = z.object({
  ...operation,
  revision: z.number().int().positive(),
  seen: z.iso.datetime({ offset: true }),
  decision: z.enum(["create", "link", "review", "reviewCreate", "refresh"]),
  document: z.string().trim().max(24).optional(),
  lead: z.string().uuid().nullable(),
  reason: z.string().trim().max(500).optional(),
});
export const portfolioActions = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("portfolioMovements"),
    ...operation,
    lead: z.string().uuid(),
    page: z.number().int().min(1).max(1_000_000),
  }),
  z.object({ action: z.literal("portfolioLeadSearch"), q: z.string().trim().min(3).max(120) }),
  z.object({ action: z.literal("portfolioStart"), institutions: z.array(bank).min(1).max(3) }),
  z.object({ action: z.literal("portfolioCoverage"), institutions: z.array(bank).min(1).max(3) }),
  z.object({
    action: z.literal("portfolioList"),
    ...institution,
    page: z.number().int().min(1).max(1_000_000),
    q: z.string().trim().max(120),
    sort: z.enum(["id", "name", "updated", "status"]),
  }),
  z.object({
    action: z.literal("portfolioImport"),
    batch: z.string().uuid(),
    items: z.array(selection).min(1).max(4),
  }),
]);
export type Selection = z.infer<typeof selection>;
