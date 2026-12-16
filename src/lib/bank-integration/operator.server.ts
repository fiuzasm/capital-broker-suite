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
const reviewRequest = { ...perBank, values: fieldValues, attachments };

const actions = z.discriminatedUnion("action", [
  noLead,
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
]);

const listClients = z.array(z.object({ id: engineId, name: z.string(), path: z.string() }));
const platforms = z.array(z.object({ id: bank, name: z.string(), products: z.array(product) }));

function useLeadValues(lead: Record<string, unknown>) {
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
    const lead = checked(await db.from("leads").select("*").eq("id", id).maybeSingle());
    if (!lead) throw new BankError(404, "Lead indisponível.");
    const defaults = useLeadValues(lead);
    const client = await leadClient(id);
    switch (input.action) {
      case "load": {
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
        return bankResponse({ operations, transfers, audit, client, requiresCpf: !defaults.cpf });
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
        const created = await engine("/clients", profile, {
          json: { values },
          key: "capital:" + id,
        });
        const folder =
          created.folder.status === "confirmed"
            ? created
            : await engine("/clients/" + created.client_id + "/folder", profile, { json: {} });
        return bankResponse(await bindFolder(id, actor, folder.client_id));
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
        const [fields, checklist, documents] = await Promise.all([
          engine("/proposal-fields", form, { query }),
          engine("/document-requirements", z.looseObject({}), { query: documentQuery }),
          client ? engine("/clients/" + client + "/documents", z.array(z.looseObject({}))) : [],
        ]);
        return bankResponse({ ...fields, defaults, checklist, documents });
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
      case "progress": {
        const op = await operation(id, input.institution);
        const [prepared, preview] = await Promise.all([
          op?.preparation_id ? engine("/proposals/prepare/" + op.preparation_id, job) : null,
          op?.preview_id ? engine("/proposals/jobs/" + op.preview_id, job) : null,
        ]);
        return bankResponse({ prepared, preview });
      }
      case "ltv":
      case "validate":
      case "preview":
        return bankResponse(await reviewBank(input, await operation(id, input.institution), actor));
    }
  } catch (error) {
    return bankFailure(error);
  }
}

async function reviewBank(
  input: Extract<z.infer<typeof actions>, { action: "ltv" | "validate" | "preview" }>,
  op: BankOperation | null,
  actor: string,
) {
  if (!op?.preparation_id || op.proposal_id || !op.product)
    throw new BankError(409, "Selecione uma preparação disponível.");
  const request = {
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
      z.object({ results: z.record(z.string(), z.looseObject({})) }),
      { json, key: hash(JSON.stringify(json)) },
    );
  }
  if (input.action === "validate") return engine("/proposals/validate", review, { json: request });
  const json = { ...request, revision: input.revision };
  const retry = op.preview_id ? await engine("/proposals/jobs/" + op.preview_id, job) : null;
  const preview = await engine("/proposals/execute", job, {
    json,
    key: hash(JSON.stringify([json, retry?.status === "failed" ? retry.job_id : null])),
  });
  await change(op.lead_id, op.institution, actor, "preview", {
    job_id: preview.job_id,
    preparation_id: op.preparation_id,
  });
  return preview;
}
