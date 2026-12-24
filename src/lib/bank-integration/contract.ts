import { z } from "zod";

export const bank = z.enum(["creditas", "cashme", "galleria"]);
export type Bank = z.infer<typeof bank>;
export const banks: Record<Bank, string> = {
  creditas: "Creditas",
  cashme: "CashMe",
  galleria: "Galleria",
};
export const mode = z.enum(["automatic", "manual"]);
export const engineId = z.string().regex(/^[a-f0-9]{64}$/);
export const proposalId = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine((id) => id !== "." && id !== ".." && !/[/\\%\p{Cc}]/u.test(id));
export const product = z.string().regex(/^[A-Z0-9_]{1,32}$/);
export const fieldValues = z
  .record(z.string().regex(/^[a-z][a-z0-9_]{0,63}$/), z.string().max(1500))
  .refine((values) => Object.keys(values).length <= 96);

export const proposal = z.object({
  platform: bank,
  proposal_id: proposalId,
  operation_type: z.string().nullable(),
  customer: z.object({ name: z.string().nullable() }),
  credit: z.object({
    requested_amount: z.string().nullable(),
    offered_amount: z.string().nullable(),
    approved_amount: z.string().nullable(),
    contracted_amount: z.string().nullable(),
    currency: z.string().nullable(),
    requested_term_months: z.number().nullable().optional(),
    approved_term_months: z.number().nullable().optional(),
    observed_values: z.record(z.string(), z.string()).optional(),
  }),
  status: z.object({
    raw_status: z.string().nullable(),
    normalized_status: z.string().nullable(),
    current_stage: z.string().nullable(),
    substage: z.string().nullable(),
    pending_reason: z.string().nullable(),
  }),
  dates: z.object({
    created_at: z.string().nullable(),
    updated_at: z.string().nullable(),
    collected_at: z.string(),
  }),
  source: z.object({
    protocol: z.string().nullable(),
    proposal_url: z.string().nullish(),
    observed_fields: z.record(z.string(), z.string()).optional(),
  }),
});
export const history = z.object({
  items: z.array(
    z.object({
      revision: z.number().int().positive(),
      occurred_at: z.iso.datetime({ offset: true }),
      current: proposal,
    }),
  ),
  total: z.number().int().nonnegative(),
});
export const job = z.object({
  job_id: z.string().uuid(),
  platform: bank,
  operation: product,
  client_id: engineId,
  status: z.enum(["queued", "running", "completed", "failed"]),
  error: z.string().nullable(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
  result: z.looseObject({}).nullable(),
  progress: z.looseObject({}).nullable(),
});
export const form = z.object({
  fields: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      type: z.string(),
      required: z.boolean(),
      options: z.array(z.string()).nullable().optional(),
      form: z
        .object({
          key: z.string(),
          label: z.string(),
          group: z.string().optional(),
          options: z.record(z.string(), z.string()),
          variant: z
            .object({ key: z.string(), label: z.string(), when: z.tuple([z.string(), z.string()]) })
            .optional(),
        })
        .optional(),
      when: z.tuple([z.string(), z.union([z.string(), z.array(z.string())])]).nullish(),
    }),
  ),
  preview_available: z.boolean(),
  sfi_draft_available: z.boolean().optional(),
  sfi_participant_draft_available: z.boolean().optional(),
  portal_limit: z.string(),
});
export const profile = z.object({
  client_id: engineId,
  folder: z.object({ status: z.string(), path: z.array(z.string()) }),
});
const participantModel = z.object({
  institution: z.literal("cashme"),
  operation: z.literal("REAL_ESTATE_FINANCING"),
  participants: z.array(
    z.object({
      id: z.string(),
      role: z.string(),
      name: z.string(),
      composes_income: z.boolean(),
      spouse_of: z.string().nullish(),
    }),
  ),
  property_owner_id: z.string().nullable(),
  ownership_confirmed: z.boolean(),
  unassigned_documents: z.array(z.string()).optional(),
});

export const review = z.object({
  revision: engineId,
  values: z.record(z.string(), z.string()),
  pending: z.record(z.string(), z.string()),
  participant_model: participantModel.optional(),
});

export type BankOperation = {
  id: string;
  lead_id: string;
  active: boolean;
  import_context?: { participants?: { role: string; name: string }[] };
  institution: Bank;
  stage: string;
  mode: z.infer<typeof mode>;
  proposal_id: string | null;
  preparation_id: string | null;
  preview_id: string | null;
  product: string | null;
  revision: number;
  bank_data: {
    raw_status?: string;
    normalized_status?: string;
    current_stage?: string;
    protocol?: string;
    credit?: z.infer<typeof proposal>["credit"];
  };
  bank_moved_at: string | null;
  bank_detected_at: string | null;
  checked_at: string | null;
};
