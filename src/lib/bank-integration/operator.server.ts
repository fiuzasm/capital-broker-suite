import { leadProduct, destination } from "./shared-form";
import { z } from "zod";
import { readAllRows } from "@/lib/read-all-rows";
import { STATUS_ORDER } from "@/lib/format";
import { readFinanceBody } from "@/lib/credit-integration/protocol";
import {
  bank,
  engineId,
  fieldValues,
  form,
  job,
  mode,
  product,
  profile,
  proposal,
  proposalId,
  review,
  type BankOperation,
} from "./contract";
import {
  bankFailure,
  bankResponse,
  change,
  checked,
  db,
  leadClient,
  operation,
  requireAdmin,
} from "./data.server";
import { BankError, engine, hash, historyPage } from "./engine.server";
import { reconcile } from "./events.server";
import { syncVersion } from "./documents.server";

const noLead = z.object({ action: z.literal("board") }).strict();
const rules = z
  .object({
    action: z.literal("rule"),
    institution: bank,
    status: z.string().regex(/^[A-Z_]{1,50}$/),
    stage: z.enum(STATUS_ORDER).nullable(),
  })
  .strict();
const leadId = z.string().uuid();
const base = { lead: leadId };
const perBank = { ...base, institution: bank };
const details = { ...perBank, proposal: proposalId };
const preparation = { ...perBank, product };
const attachments = z.array(engineId).max(50);
const reviewRequest = {
  ...perBank,
  values: fieldValues,
  attachments,
  eligibility: z.string().uuid().optional(),
};

const actions = z.discriminatedUnion("action", [
  noLead,
  z
    .object({
      action: z.literal("saveReview"),
      ...base,
      product,
      revision: z.number().int().min(0).max(1000000),
      edits: z
        .record(z.string().regex(/^[a-z][a-z0-9_]{0,63}$/), z.string().max(1500))
        .refine((v) => Object.keys(v).length <= 150),
      documents: attachments,
    })
    .strict(),
  z
    .object({
      action: z.literal("decision"),
      ...perBank,
      analysis: z.string().uuid(),
      authorized: z.literal(true),
      decision: z.enum(["keep", "reduce", "revalue"]),
      reason: z.string().trim().min(8).max(500),
      appraisal: z.string().max(30).optional(),
      document_id: engineId.optional(),
      evidence_reference: z.string().max(300).optional(),
      evidence_confirmed: z.boolean().optional(),
    })
    .strict(),
  z.object({ action: z.literal("frame"), ...perBank, job: z.string().uuid() }).strict(),
  rules,
  z.object({ action: z.literal("catalog") }).strict(),
  z.object({ action: z.literal("load"), ...base }),
  z.object({ action: z.literal("folderSearch"), ...base, query: z.string().trim().max(120) }),
  z.object({
    action: z.literal("folderSelect"),
    ...base,
    client: engineId,
    confirmed: z.literal(true),
  }),
  z.object({
    action: z.literal("folderCreate"),
    ...base,
    cpf: z.string().trim().max(20).optional(),
  }),
  z.object({ action: z.literal("sync"), ...base, version: z.string().uuid() }),
  z.object({
    action: z.literal("search"),
    ...perBank,
    search: z.string().trim().max(120),
    by: z.enum(["name", "id"]),
  }),
  z.object({
    action: z.literal("details"),
    ...details,
    page: z.number().int().min(1).max(10000).default(1),
  }),
  z.object({ action: z.literal("link"), ...details, confirmed: z.literal(true) }),
  z.object({ action: z.literal("unlink"), ...details, reason: z.string().trim().min(8).max(300) }),
  z.object({ action: z.literal("mode"), ...perBank, mode }),
  z.object({ action: z.literal("stage"), ...perBank, stage: z.enum(STATUS_ORDER) }),
  z.object({ action: z.literal("form"), ...preparation }),
  z.object({
    action: z.literal("prepare"),
    ...preparation,
    attachments,
    analyzeDocuments: z.boolean(),
  }),
  z.object({ action: z.literal("progress"), ...perBank }),
  z.object({ action: z.literal("ltv"), ...reviewRequest }),
  z.object({ action: z.literal("validate"), ...reviewRequest }),
  z.object({ action: z.literal("preview"), ...reviewRequest, revision: engineId }),
  z
    .object({
      action: z.literal("cashmeDraft"),
      ...reviewRequest,
      institution: z.literal("cashme"),
      revision: engineId,
      saveDraft: z.literal(true),
    })
    .strict(),
]);

const listClients = z.array(z.object({ id: engineId, name: z.string(), path: z.string() }));
const platforms = z.array(z.object({ id: bank, name: z.string(), products: z.array(product) }));

function leadDefaults(lead: Record<string, unknown>) {
  const values = {
    name: lead.client_name,
    cpf: lead.client_type === "PF" ? lead.tax_id : undefined,
    cnpj: lead.client_type === "PJ" ? lead.tax_id : undefined,
    cashme_company_tax_id: lead.client_type === "PJ" ? lead.tax_id : undefined,
    cashme_person_type: lead.client_type === "PJ" ? "Pessoa jurídica" : "Pessoa física",
    galleria_person_type: lead.client_type === "PJ" ? "Pessoa Jurídica" : "Pessoa Física",
    email: lead.email,
    phone: lead.phone,
    marital_status: lead.marital_status,
    birth_date: lead.birth_date,
    monthly_income: lead.monthly_income,
    occupation: lead.occupation,
    profession: lead.professional_situation,
    credit_amount: lead.desired_credit,
    property_value: lead.property_value,
    property_zip: lead.property_cep,
    property_address: lead.property_street,
    property_number: lead.property_number,
    property_city: lead.property_city,
    property_state: lead.property_state,
    property_neighborhood: lead.property_neighborhood,
    property_type: lead.property_type,
    city: lead.property_city ?? lead.city,
    state: lead.property_state,
    complement: lead.property_complement,
    property_financed_balance: lead.property_remaining_balance,
    debt: lead.property_remaining_balance,
    spouse_name: lead.spouse_name,
    spouse_cpf: lead.spouse_tax_id,
    spouse_email: lead.spouse_email,
    spouse_phone: lead.spouse_phone,
    spouse_birth_date: lead.spouse_birth_date,
    residential_zip: lead.client_cep,
    residential_address: lead.client_street,
    residential_number: lead.client_number,
    residential_complement: lead.client_complement,
    residential_neighborhood: lead.client_neighborhood,
    residential_city: lead.client_city ?? lead.city,
    residential_state: lead.client_state,
  };
  return Object.fromEntries(
    Object.entries(values)
      .filter(
        ([, value]) => (typeof value === "string" && value.trim()) || typeof value === "number",
      )
      .map(([key, value]) => [key, String(value)]),
  );
}

async function bindFolder(lead: string, actor: string, id: string) {
  const folder = await engine("/clients/" + id + "/profile", profile);
  if (folder.client_id !== id || folder.folder.status !== "confirmed")
    throw new BankError(409, "A pasta ainda aguarda confirmação no Nextcloud.");
  checked(
    await db
      .from("bank_lead_clients")
      .upsert(
        { lead_id: lead, engine_client_id: id },
        { onConflict: "lead_id", ignoreDuplicates: true },
      ),
  );
  if ((await leadClient(lead)) !== id)
    throw new BankError(409, "O lead já está vinculado a outra pasta.");
  checked(
    await db.from("bank_operation_audit").insert({
      lead_id: lead,
      actor,
      source: "admin",
      action: "folder",
      details: { engine_client_id: id },
    }),
  );
  return folder;
}

async function board() {
  const cards = await readAllRows((after, limit) => {
    const query = db.from("bank_operations").select("*, leads(client_name,client_type,city)");
    return (after ? query.gt("id", after) : query).order("id").limit(limit);
  });
  const mapping = checked(
    await db.from("bank_status_rules").select("*").order("institution").order("bank_status"),
  );
  return { cards, rules: mapping };
}

export async function bankOperator(request: Request) {
  try {
    const actor = await requireAdmin(request);
    const bytes = await readFinanceBody(request, 100000);
    if (!bytes) return bankResponse({ error: "Requisição excede o limite." }, 413);
    let raw: unknown;
    try {
      raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      return bankResponse({ error: "Requisição inválida." }, 400);
    }
    const parsed = actions.safeParse(raw);
    if (!parsed.success) return bankResponse({ error: "Ação ou dados inválidos." }, 400);
    const input = parsed.data;
    if (input.action === "catalog")
      return bankResponse(await engine("/financial-platforms", platforms));
    if (input.action === "board") return bankResponse(await board());
    if (input.action === "rule") {
      checked(
        await db.rpc("bank_set_rule", {
          p_actor: actor,
          p_institution: input.institution,
          p_status: input.status,
          p_stage: input.stage,
        }),
      );
      return bankResponse({ saved: true });
    }

    const id = input.lead;
    const lead = checked(
      await db.from("leads").select("*, products(name)").eq("id", id).maybeSingle(),
    );
    if (!lead) throw new BankError(404, "Lead indisponível.");
    const defaults = leadDefaults(lead);
    const official = leadProduct(lead.operation_type, lead.products?.name);
    let permitted: string | null = null;
    if (
      ["form", "prepare", "validate", "ltv", "preview", "cashmeDraft", "decision"].includes(
        input.action,
      ) &&
      "institution" in input
    ) {
      const catalog = await engine("/financial-platforms", platforms);
      permitted = destination(
        official,
        input.institution,
        catalog.find((item) => item.id === input.institution)?.products ?? [],
      );
      if (!permitted || ("product" in input && input.product !== permitted))
        throw new BankError(
          409,
          "Confira o produto cadastrado no lead e a compatibilidade da instituição.",
        );
    }
    const client = await leadClient(id);
    switch (input.action) {
      case "saveReview": {
        if (input.product !== official) throw new BankError(409, "O produto do lead mudou.");
        const last = checked(
          await db
            .from("bank_review_versions")
            .select("revision,edits,documents")
            .eq("lead_id", id)
            .eq("product", official)
            .order("revision", { ascending: false })
            .limit(1)
            .maybeSingle(),
        );
        if ((last?.revision ?? 0) !== input.revision)
          throw new BankError(
            409,
            "Outro operador revisou estes dados. Reabra a ficha para conferir as alterações.",
          );
        const revision = input.revision + 1;
        checked(
          await db.from("bank_review_versions").insert({
            lead_id: id,
            product: official,
            actor,
            revision,
            edits: input.edits,
            documents: input.documents,
          }),
        );
        return bankResponse({ revision });
      }
      case "load": {
        const draft = official
          ? checked(
              await db
                .from("bank_review_versions")
                .select("edits,documents,revision")
                .eq("lead_id", id)
                .eq("product", official)
                .order("revision", { ascending: false })
                .limit(1)
                .maybeSingle(),
            )
          : null;
        const operations = checked(await db.from("bank_operations").select("*").eq("lead_id", id));
        const transfers = checked(
          await db.from("bank_document_transfers").select("*").eq("lead_id", id),
        );
        const audit = checked(
          await db
            .from("bank_operation_audit")
            .select("id,institution,action,source,created_at,details")
            .eq("lead_id", id)
            .order("id", { ascending: false })
            .limit(25),
        );
        return bankResponse({
          draft,
          operations,
          transfers,
          audit,
          client,
          product: official,
          requiresCpf: !defaults.cpf,
        });
      }
      case "folderSearch":
        return bankResponse(
          await engine("/clients", listClients, {
            query: { q: input.query || lead.client_name, limit: "25" },
          }),
        );
      case "folderSelect":
        return bankResponse(await bindFolder(id, actor, input.client));
      case "folderCreate": {
        if (client) return bankResponse(await engine("/clients/" + client + "/profile", profile));
        const values = Object.fromEntries(
          [
            "name",
            "cpf",
            "birth_date",
            "email",
            "phone",
            "monthly_income",
            "occupation",
            "spouse_name",
            "spouse_cpf",
            "spouse_email",
            "spouse_phone",
            "spouse_birth_date",
            "residential_zip",
            "residential_address",
            "residential_number",
            "residential_complement",
            "residential_neighborhood",
            "residential_city",
            "residential_state",
          ]
            .filter((key) => defaults[key])
            .map((key) => [key, defaults[key]]),
        );
        if (input.cpf) values.cpf = input.cpf;
        if (!values.cpf) throw new BankError(422, "Informe o CPF do titular ou do responsável.");
        const created = await engine(
          "/clients",
          profile.extend({ reused_folder: z.boolean().optional() }),
          {
            json: { values, reuse_confirmed_folder: true },
            key: "capital:" + id,
          },
        );
        const folder =
          created.folder.status === "confirmed"
            ? created
            : await engine("/clients/" + created.client_id + "/folder", profile, { json: {} });
        return bankResponse({
          ...(await bindFolder(id, actor, folder.client_id)),
          reused_folder: created.reused_folder === true,
        });
      }
      case "sync":
        if (!client) throw new BankError(409, "Selecione a pasta antes de sincronizar.");
        return bankResponse(await syncVersion(id, client, input.version));
      case "search": {
        const query: Record<string, string> = { platform: input.institution, page_size: "30" };
        query[input.by === "id" && input.search ? "proposal_id" : "customer_name"] =
          input.search || lead.client_name.slice(0, 120);
        return bankResponse(
          await engine("/proposals", z.object({ items: z.array(proposal), total: z.number() }), {
            query,
          }),
        );
      }
      case "details":
        return bankResponse(await historyPage(input.institution, input.proposal, input.page));
      case "link": {
        const candidate = await engine(
          "/proposals/" + encodeURIComponent(input.proposal),
          proposal,
          { query: { platform: input.institution } },
        );
        if (candidate.proposal_id !== input.proposal || candidate.platform !== input.institution)
          throw new BankError(409, "A identidade da proposta não corresponde à seleção.");
        const linked = await change(id, input.institution, actor, "link", {
          proposal_id: input.proposal,
        });
        try {
          await reconcile(linked, "manual_link");
        } catch {
          return bankResponse({ ...linked, historyPending: true });
        }
        return bankResponse({ saved: true });
      }
      case "unlink":
        return bankResponse(
          await change(id, input.institution, actor, "unlink", {
            proposal_id: input.proposal,
            reason: input.reason,
          }),
        );
      case "mode":
      case "stage":
        return bankResponse(
          await change(
            id,
            input.institution,
            actor,
            input.action,
            input.action === "mode" ? { mode: input.mode } : { stage: input.stage },
          ),
        );
      case "form": {
        const query = { platform: input.institution, operation: input.product };
        const documentQuery: Record<string, string> = {
          platform_id: input.institution,
          operation: input.product,
        };
        if (client) documentQuery.client_id = client;
        const [fields, checklist, documents, registered] = await Promise.all([
          engine("/proposal-fields", form, { query }),
          engine("/document-requirements", z.looseObject({}), { query: documentQuery }),
          client ? engine("/clients/" + client + "/documents", z.array(z.looseObject({}))) : [],
          client
            ? engine(
                "/clients/" + client + "/profile",
                profile.extend({ values: z.record(z.string(), z.string()) }),
              )
            : null,
        ]);
        return bankResponse({
          ...fields,
          defaults: { ...registered?.values, ...defaults },
          checklist,
          documents,
        });
      }
      case "prepare": {
        if (!client) throw new BankError(409, "Selecione ou crie a pasta do cliente.");
        const previous = await operation(id, input.institution);
        if (previous?.proposal_id)
          throw new BankError(409, "Já existe proposta vinculada a esta instituição.");
        const retry = previous?.preparation_id
          ? await engine("/proposals/prepare/" + previous.preparation_id, job)
          : null;
        const json = {
          client_id: client,
          platform: input.institution,
          operation: input.product,
          document_ids: [...new Set(input.attachments)].sort(),
          mode: input.analyzeDocuments ? "local" : "manual",
          reuse_document_cache: !input.analyzeDocuments && input.attachments.length > 0,
        };
        const prepared = await engine("/proposals/prepare", job, {
          json,
          key: hash(JSON.stringify([id, json, retry?.status === "failed" ? retry.job_id : null])),
        });
        return bankResponse(
          await change(id, input.institution, actor, "prepare", {
            job_id: prepared.job_id,
            product: input.product,
          }),
        );
      }
      case "decision": {
        const op = await operation(id, input.institution);
        const schema = z.object({
          preparation_id: z.string().uuid(),
          results: z.record(z.string(), z.looseObject({})),
          history: z.array(z.looseObject({})),
        });
        const path = "/proposals/eligibility/" + input.analysis;
        if (!op?.preparation_id || op.proposal_id || op.product !== permitted)
          throw new BankError(409, "Preparação indisponível.");
        const analysis = await engine(path, schema);
        if (analysis.preparation_id !== op.preparation_id || !analysis.results[input.institution])
          throw new BankError(409, "A análise pertence a outra operação.");
        checked(
          await db.from("bank_operation_audit").insert({
            lead_id: id,
            operation_id: op.id,
            institution: input.institution,
            actor,
            source: "admin",
            action: "eligibility_authorized",
            details: { analysis_id: input.analysis, decision: input.decision },
          }),
        );
        return bankResponse(
          await engine(path + "/" + input.institution + "/confirm", schema, {
            json: {
              action: input.decision,
              authorized: true,
              reason: input.reason,
              appraisal: input.appraisal,
              document_id: input.document_id,
              evidence_reference: input.evidence_reference,
              evidence_confirmed: input.evidence_confirmed,
            },
          }),
        );
      }
      case "frame": {
        const op = await operation(id, input.institution);
        if (!op || op.proposal_id) throw new BankError(404, "Prévia indisponível.");
        const grant = checked(
          await db
            .from("bank_operation_audit")
            .select("id")
            .eq("operation_id", op.id)
            .eq("actor", actor)
            .eq("action", op.preview_id === input.job ? "preview" : "cashme_draft")
            .contains("details", { job_id: input.job })
            .gte("created_at", new Date(Date.now() - 1800000).toISOString())
            .limit(1),
        );
        if (!grant?.length) throw new BankError(403, "Sessão de visualização indisponível.");
        return bankResponse(
          await engine(
            "/proposals/jobs/" + input.job + "/frame",
            z.object({
              image: z.string().max(1500000),
              field: z.string().nullable(),
              at: z.number(),
            }),
          ),
        );
      }
      case "progress": {
        const op = await operation(id, input.institution);
        const [prepared, preview] = await Promise.all([
          op?.preparation_id ? engine("/proposals/prepare/" + op.preparation_id, job) : null,
          op?.preview_id ? engine("/proposals/jobs/" + op.preview_id, job) : null,
        ]);
        const saved =
          op && input.institution === "cashme"
            ? checked(
                await db
                  .from("bank_operation_audit")
                  .select("details")
                  .eq("operation_id", op.id)
                  .eq("action", "cashme_draft")
                  .order("id", { ascending: false })
                  .limit(1)
                  .maybeSingle(),
              )
            : null;
        const draftId = z.object({ job_id: z.string().uuid() }).safeParse(saved?.details);
        const draft = draftId.success
          ? await engine("/proposals/cashme/drafts/" + draftId.data.job_id, job)
          : null;
        return bankResponse({ prepared, preview, draft });
      }
      case "ltv":
      case "validate":
      case "cashmeDraft":
      case "preview": {
        const op = await operation(id, input.institution);
        if (op?.product !== permitted)
          throw new BankError(409, "Prepare novamente para o produto atual do lead.");
        return bankResponse(await reviewBank(input, op, actor));
      }
    }
  } catch (error) {
    return bankFailure(error);
  }
}

async function reviewBank(
  input: Extract<
    z.infer<typeof actions>,
    { action: "ltv" | "validate" | "preview" | "cashmeDraft" }
  >,
  op: BankOperation | null,
  actor: string,
) {
  if (!op?.preparation_id || op.proposal_id || !op.product)
    throw new BankError(409, "Selecione uma preparação disponível.");
  const request = {
    eligibility_id: input.eligibility,
    preparation_id: op.preparation_id,
    values: input.values,
    attachment_ids: [...new Set(input.attachments)].sort(),
  };
  if (input.action === "ltv") {
    const json = {
      preparation_id: op.preparation_id,
      values: input.values,
      operation: op.product,
      platforms: [op.institution],
    };
    return engine(
      "/proposals/eligibility/analyze",
      z.object({
        analysis_id: z.string().uuid(),
        results: z.record(z.string(), z.looseObject({})),
      }),
      { json, key: hash(JSON.stringify(json)) },
    );
  }
  if (input.action === "validate") return engine("/proposals/validate", review, { json: request });
  const json = { ...request, revision: input.revision };
  if (input.action === "cashmeDraft") {
    if (op.institution !== "cashme" || op.product !== "REAL_ESTATE_FINANCING")
      throw new BankError(409, "Rascunho indisponível para este produto.");
    const authorization = {
      lead_id: op.lead_id,
      operation_id: op.id,
      institution: op.institution,
      actor,
      source: "admin",
    };
    const scope = { preparation_id: op.preparation_id, revision: input.revision };
    checked(
      await db
        .from("bank_operation_audit")
        .insert({ ...authorization, action: "cashme_draft_authorized", details: scope }),
    );
    const draft = await engine("/proposals/cashme/sfi-drafts", job, {
      json: { ...json, save_draft: true },
    });
    checked(
      await db.from("bank_operation_audit").insert({
        ...authorization,
        action: "cashme_draft",
        details: { ...scope, job_id: draft.job_id },
      }),
    );
    return draft;
  }
  const retry = op.preview_id ? await engine("/proposals/jobs/" + op.preview_id, job) : null;
  const officialGalleria = op.institution === "galleria";
  if (officialGalleria && retry && ["queued", "running"].includes(retry.status)) return retry;
  const previewKey = officialGalleria
    ? [json, "galleria-official", retry?.job_id ?? null]
    : [json, retry?.status === "failed" ? retry.job_id : null];
  const preview = await engine("/proposals/execute", job, {
    json,
    key: hash(JSON.stringify(previewKey)),
  });
  await change(op.lead_id, op.institution, actor, "preview", {
    job_id: preview.job_id,
    preparation_id: op.preparation_id,
  });
  return preview;
}
