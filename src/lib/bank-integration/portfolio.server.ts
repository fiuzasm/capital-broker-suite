import { z } from "zod";
import { bank, proposal, type Bank, type BankOperation } from "./contract";
import { BankError, engine } from "./engine.server";
import { checked, db } from "./data.server";
import { observation, readObservations, reconcile } from "./events.server";
import { leadProduct } from "./shared-form";
import { type portfolioActions, type Selection } from "./portfolio";
import { validateTaxId } from "@/lib/taxId";

const candidate = z.object({ id: z.string().uuid(), client_name: z.string(), exact: z.boolean() });
const item = z.object({
  proposal,
  holder: z
    .object({
      document: z.string().nullable(),
      email: z.string().nullable(),
      phone: z.string().nullable(),
      participants: z
        .array(z.object({ role: z.string().max(80), name: z.string().max(250) }))
        .optional(),
    })
    .nullable(),
  revision: z.number().int().positive(),
  last_seen: z.iso.datetime({ offset: true }),
});
const inventory = z.object({ items: z.array(item), total: z.number().int().nonnegative() });
const job = z.object({
  job_id: z.string().uuid(),
  platform: bank,
  status: z.enum(["queued", "running", "completed", "partial_failed", "failed"]),
  proposals_found: z.number(),
  proposals_processed: z.number(),
  proposals_failed: z.number(),
  finished_at: z.string().nullable(),
  started_at: z.string().nullable(),
  errors: z.array(z.object({ reason: z.string() })),
});
const coverage = z.object({
  job: job.nullable(),
  last_success: z.string().nullable(),
  total: z.number(),
});
const operationTypes: Record<string, string> = {
  HOME_EQUITY: "cgi",
  REAL_ESTATE_FINANCING: "real_estate_financing",
  AUTO_EQUITY: "auto_equity",
};
type Item = z.infer<typeof item>;

function identity(row: Item) {
  const document = row.holder?.document ?? "";
  if (/^[0-9A-Z]{12}[0-9]{2}$/.test(document) && /[A-Z]/.test(document)) return document;
  const validated = validateTaxId(document);
  return validated.isValid ? validated.digits : null;
}

function validatedReviewDocument(value: string) {
  if (!/^[0-9./ -]+$/.test(value)) return null;
  const result = validateTaxId(value);
  return result.isValid ? result.digits : null;
}

async function classify(row: Item) {
  const operation = checked(
    await db
      .from("bank_operations")
      .select("*")
      .eq("institution", row.proposal.platform)
      .eq("proposal_id", row.proposal.proposal_id)
      .maybeSingle(),
  ) as BankOperation | null;
  if (operation)
    return { situation: "refresh" as const, operation, lead: operation.lead_id, candidates: [] };
  const document = identity(row);
  const matches = z.array(candidate).parse(
    checked(
      await db.rpc("bank_portfolio_candidates", {
        p_document: document,
        p_name: row.proposal.customer.name,
      }),
    ),
  );
  const exact = matches.filter((entry) => entry.exact);
  if (exact.length === 1)
    return { situation: "link" as const, lead: exact[0].id, candidates: exact, operation: null };
  if (document && !matches.length && (row.proposal.customer.name?.trim().length ?? 0) >= 2)
    return { situation: "create" as const, lead: null, candidates: [], operation: null };
  return { situation: "review" as const, lead: null, candidates: matches, operation: null };
}

async function apply(actor: string, batch: string, accepted: Selection) {
  const [row] = (
    await engine("/portfolio", inventory, {
      query: {
        platform: accepted.institution,
        proposal_id: accepted.proposal,
        page_size: "1",
      },
    })
  ).items;
  if (
    !row ||
    row.proposal.platform !== accepted.institution ||
    row.proposal.proposal_id !== accepted.proposal
  )
    throw new BankError(404, "Proposta indisponível.");
  const identified = await classify(row);
  if (identified.operation) {
    await reconcile(identified.operation, "portfolio_refresh");
    return { result: "already", lead: identified.lead };
  }
  if (row.revision !== accepted.revision || row.last_seen !== accepted.seen)
    throw new BankError(409, "A coleta mudou após a revisão. Atualize a seleção.");
  const bankDocument = identity(row);
  const review = accepted.decision === "review" || accepted.decision === "reviewCreate";
  const confirmedDocument = accepted.document ? validatedReviewDocument(accepted.document) : null;
  if (
    accepted.document &&
    (!review || !confirmedDocument || (bankDocument && bankDocument !== confirmedDocument))
  )
    throw new BankError(409, "Confira o documento informado com o titular da proposta.");
  if (
    (accepted.decision === "link" &&
      (identified.situation !== "link" || identified.lead !== accepted.lead)) ||
    (review &&
      (identified.situation !== "review" ||
        (accepted.reason?.length ?? 0) < 8 ||
        (accepted.decision === "review" && !accepted.lead))) ||
    accepted.decision === "refresh"
  )
    throw new BankError(409, "A situação no CRM mudou. Revise a seleção.");
  if (accepted.decision === "reviewCreate") {
    if (!confirmedDocument)
      throw new BankError(422, "Informe o CPF ou CNPJ conferido para criar o lead.");
    const matches = checked(
      await db.rpc("bank_portfolio_candidates", {
        p_document: confirmedDocument,
        p_name: row.proposal.customer.name,
      }),
    );
    if (matches.length)
      throw new BankError(
        409,
        "Já existe um cadastro possível. Pesquise e selecione o lead correto.",
      );
  }
  const revisions = await readObservations(accepted.institution, accepted.proposal, 0);
  if (revisions.at(-1)?.revision !== row.revision)
    throw new BankError(409, "O histórico mudou após a revisão. Atualize a seleção.");
  const operationName = row.proposal.operation_type?.trim().toLowerCase() ?? "";
  const exactPortalTypes: Record<string, string> = {
    "imóvel em garantia": "cgi",
    "empréstimo com garantia de imóvel": "cgi",
    "veículo em garantia": "auto_equity",
    "financiamento de imóvel": "real_estate_financing",
    "financiamento até 50% ltv": "real_estate_financing",
  };
  const proposedProduct = leadProduct(null, operationName);
  const crmProduct =
    exactPortalTypes[operationName] ?? (proposedProduct && operationTypes[proposedProduct]) ?? null;
  return checked(
    await db.rpc("bank_import_proposal", {
      p_actor: actor,
      p_institution: accepted.institution,
      p_proposal: accepted.proposal,
      p_choice: accepted.decision === "reviewCreate" ? "create" : accepted.decision,
      p_lead: accepted.lead,
      p_reason: confirmedDocument
        ? "Documento conferido pelo administrador. " + (accepted.reason ?? "")
        : (accepted.reason ?? null),
      p_batch: batch,
      p_product: crmProduct,
      p_holder: {
        name: row.proposal.customer.name,
        document: bankDocument ?? confirmedDocument,
        email: z.email().safeParse(row.holder?.email).data ?? null,
        phone:
          row.holder?.phone && /^[+() .0-9-]{8,25}$/.test(row.holder.phone)
            ? row.holder.phone
            : null,
        requested_amount: row.proposal.credit.requested_amount,
        participants: row.holder?.participants ?? [],
      },
      p_history: revisions.map(observation),
      p_last_seen: row.last_seen,
    }),
  );
}

export async function portfolioOperator(input: z.infer<typeof portfolioActions>, actor: string) {
  switch (input.action) {
    case "portfolioLeadSearch": {
      const document = validatedReviewDocument(input.q);
      if (document) {
        const matches = z.array(candidate).parse(
          checked(
            await db.rpc("bank_portfolio_candidates", {
              p_document: document,
              p_name: null,
            }),
          ),
        );
        return matches.map(({ id, client_name }) => ({ id, client_name }));
      }
      const escaped = input.q.replace(/[\\%_]/g, "\\$&");
      return checked(
        await db
          .from("leads")
          .select("id, client_name")
          .ilike("client_name", "%" + escaped + "%")
          .order("client_name")
          .order("id")
          .limit(15),
      );
    }
    case "portfolioMovements": {
      const linked = checked(
        await db
          .from("bank_operations")
          .select("id")
          .eq("lead_id", input.lead)
          .eq("institution", input.institution)
          .eq("proposal_id", input.proposal)
          .maybeSingle(),
      );
      if (!linked) throw new BankError(404, "Operação indisponível.");
      return engine(
        "/portfolio/movements",
        z.object({
          total: z.number(),
          items: z.array(
            z.object({
              title: z.string(),
              description: z.string().nullable(),
              occurred_at: z.string().nullable(),
            }),
          ),
        }),
        {
          query: {
            platform: input.institution,
            proposal_id: input.proposal,
            page: String(input.page),
          },
        },
      );
    }
    case "portfolioStart":
    case "portfolioCoverage": {
      const institutions: Bank[] = [...new Set(input.institutions)];
      return Promise.all(
        institutions.map(async (institution) => {
          try {
            if (input.action === "portfolioStart")
              await engine("/sync/" + institution, job, { json: {} });
            return {
              institution,
              ...(await engine("/portfolio/coverage", coverage, {
                query: { platform: institution },
              })),
            };
          } catch {
            return { institution, error: "Não foi possível consultar o estado da carteira." };
          }
        }),
      );
    }
    case "portfolioList": {
      const { items, total } = await engine("/portfolio", inventory, {
        query: {
          platform: input.institution,
          page: String(input.page),
          q: input.q,
          sort: input.sort,
          page_size: "20",
        },
      });
      const results = [];
      for (let start = 0; start < items.length; start += 4) {
        const classified = await Promise.all(
          items.slice(start, start + 4).map(async (entry) => {
            if (entry.proposal.platform !== input.institution)
              throw new BankError(502, "Carteira incompatível.");
            const { situation, lead, candidates } = await classify(entry);
            const p = entry.proposal;
            return {
              institution: p.platform,
              proposal: p.proposal_id,
              name: p.customer.name,
              product: p.operation_type,
              status: p.status.raw_status,
              updated: p.dates.updated_at,
              seen: entry.last_seen,
              revision: entry.revision,
              situation,
              lead,
              candidates,
              documentEnd: identity(entry)?.slice(-4) ?? null,
            };
          }),
        );
        results.push(...classified);
      }
      return { total, items: results };
    }
    case "portfolioImport": {
      if (
        input.items.length > 1 &&
        input.items.some(
          (entry) => entry.decision === "review" || entry.decision === "reviewCreate",
        )
      )
        throw new BankError(400, "Revise as identidades ambíguas individualmente.");
      const results = [];
      for (const entry of input.items) {
        try {
          results.push({
            ...(await apply(actor, input.batch, entry)),
            proposal: entry.proposal,
            institution: entry.institution,
          });
        } catch (error) {
          const failure =
            error instanceof BankError ? error.message : "Não foi possível importar a proposta.";
          const audit = await db.from("bank_operation_audit").insert({
            actor,
            institution: entry.institution,
            action: "portfolio_failure",
            source: "admin",
            details: { proposal_id: entry.proposal, batch: input.batch, reason: failure },
          });
          if (audit.error)
            console.warn(JSON.stringify({ source: "bank_portfolio", error: "audit_unavailable" }));
          results.push({
            result: "failed",
            proposal: entry.proposal,
            institution: entry.institution,
            error: failure,
          });
        }
      }
      return results;
    }
  }
}
