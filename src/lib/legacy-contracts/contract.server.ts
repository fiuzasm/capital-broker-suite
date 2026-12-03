import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { readFinanceBody } from "@/lib/credit-integration/protocol";
import { financeRpc } from "@/lib/credit-integration/service.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { generateContractDocx, buildPreviewText, getPathValue } from "./docx.server.js";
import { normalizeDocument, sanitizeFilename } from "./format.js";

const docxType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const safeHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const compactText = z.string().max(240);
const fields = z.record(z.string().max(60), compactText);
const snapshotInput = z.object({
  partner: z.object({
    legal_name: z.string().trim().min(1).max(160),
    person_type: z.enum(["Pessoa Jurídica", "Pessoa Física"]),
    document: compactText,
    trade_name: compactText.optional(),
    email: compactText.optional(),
    phone: compactText.optional(),
    address: fields,
  }),
  representative: fields,
  bank: fields.and(z.object({ account_type: compactText })),
  contract: fields,
});
const uuid = z.string().uuid();
const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel"), id: uuid, reason: z.string().trim().min(4).max(500) }),
  z.object({
    action: z.enum(["preview", "draft", "generate"]),
    templateVersionId: uuid,
    snapshot: snapshotInput,
  }),
]);
const replacements = z
  .array(z.object({ match: z.string().min(1).max(1000), replace: z.string().max(1000) }))
  .max(150);
const fieldSchema = z
  .array(
    z.object({
      key: z.string().max(120),
      label: compactText.optional(),
      required: z.boolean().optional(),
    }),
  )
  .max(150);

const result = (body: object, status = 200) =>
  Response.json(body, { status, headers: safeHeaders });
const failure = (error: string, status: number) => result({ error }, status);

async function authorize(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer ([\w.-]+)$/)?.[1];
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !key || token.length > 4096) return null;
  const client: SupabaseClient = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data } = await client.auth.getClaims(token);
  if (data?.claims.aal !== "aal2") return null;
  const { data: allowed } = await client.rpc("legacy_contract_admin");
  return allowed === true ? { client, actor: data.claims.sub } : null;
}

export function legacyWebdav(path: string, init: RequestInit = {}) {
  const segments = path.split("/");
  if (
    segments.some(
      (part) => !/^[\p{L}\p{N}_. -]{1,240}$/u.test(part) || part === "." || part === "..",
    )
  )
    throw new Error("Invalid storage path");
  const url = new URL(process.env.NEXTCLOUD_WEBDAV_BASE_URL ?? "");
  const localFixture =
    url.protocol === "http:" &&
    url.hostname === "127.0.0.1" &&
    process.env.LEGACY_CONTRACT_LOCAL_FIXTURE === "true" &&
    process.env.VERCEL !== "1";
  if (
    (!localFixture && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error("Invalid storage configuration");
  const user = process.env.NEXTCLOUD_WEBDAV_USERNAME;
  const password = process.env.NEXTCLOUD_WEBDAV_PASSWORD;
  if (!user || !password) throw new Error("Missing storage configuration");
  url.pathname =
    url.pathname.replace(/\/+$/, "") + "/" + segments.map(encodeURIComponent).join("/");
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`);
  return fetch(url, { ...init, headers, redirect: "error", signal: AbortSignal.timeout(10_000) });
}

async function loadTemplate(source: string) {
  const path = source.replace(/^(local:|webdav:)/, "");
  if (!/^(contract-templates)\/[A-Za-z0-9_.-]+\.docx$/.test(path))
    throw new Error("Invalid template");
  let bytes: Uint8Array | null;
  if (source.startsWith("local:")) {
    const { data, error } = await supabaseAdmin.storage
      .from("legacy-contract-templates")
      .download(path);
    if (error || !data || data.size > 1024 * 1024) throw new Error("Missing template");
    bytes = new Uint8Array(await data.arrayBuffer());
  } else {
    const response = await legacyWebdav(path);
    if (!response.ok) throw new Error("Missing template");
    bytes = await readFinanceBody(response, 1024 * 1024);
  }
  if (!bytes || bytes[0] !== 80 || bytes[1] !== 75) throw new Error("Invalid document package");
  return bytes;
}

async function publishDocument(path: string, number: string, bytes: Uint8Array) {
  for (const directory of ["contratos", `contratos/${number}`]) {
    const response = await legacyWebdav(directory, { method: "MKCOL" });
    if (![201, 405].includes(response.status)) throw new Error("Storage unavailable");
  }
  const response = await legacyWebdav(path, {
    method: "PUT",
    headers: { "Content-Type": docxType, "If-None-Match": "*" },
    body: new Uint8Array(bytes).buffer,
  });
  if (!response.ok) throw new Error("Upload unavailable");
}

export async function legacyContracts(request: Request) {
  const url = new URL(request.url);
  if (request.method === "POST") {
    if (request.headers.get("origin") !== url.origin) return failure("Origem não autorizada.", 403);
    if (request.headers.get("content-type") !== "application/json")
      return failure("Solicitação inválida.", 415);
  }
  try {
    const auth = await authorize(request);
    if (!auth)
      return failure("Confirme a autenticação multifator com uma conta administradora.", 403);
    const { client, actor } = auth;
    const record = (action: string, data: object) =>
      financeRpc("legacy_contract_record", {
        p_actor: actor,
        p_action: action,
        p_data: data,
      });
    if (request.method === "GET") {
      const id = url.searchParams.get("download");
      if (!id) {
        const [templates, contracts] = await Promise.all([
          client
            .from("contract_templates")
            .select("id,name,status,contract_template_versions(id,version,status,fields_schema)")
            .order("created_at", { ascending: false }),
          client
            .from("generated_contracts")
            .select(
              "id,contract_number,counterparty_name,counterparty_document,status,created_at,docx_filename,pdf_filename,contract_templates(name),contract_template_versions(version)",
            )
            .order("created_at", { ascending: false })
            .limit(80),
        ]);
        if (templates.error || contracts.error) throw new Error("Unavailable");
        return result({ templates: templates.data, contracts: contracts.data });
      }
      const type = url.searchParams.get("type") ?? "docx";
      if (!uuid.safeParse(id).success || !["docx", "pdf"].includes(type))
        return failure("Arquivo inválido.", 400);
      const { data: contract } = await client
        .from("generated_contracts")
        .select("docx_file,docx_filename,pdf_file,pdf_filename")
        .eq("id", id)
        .maybeSingle();
      const path = type === "pdf" ? contract?.pdf_file : contract?.docx_file;
      const filename = type === "pdf" ? contract?.pdf_filename : contract?.docx_filename;
      if (!filename || !path?.startsWith("contratos/"))
        return failure("Arquivo ainda indisponível.", 404);
      const file = await legacyWebdav(path);
      if (!file.ok) return failure("Arquivo ainda indisponível.", file.status === 404 ? 404 : 503);
      await record(type, { id });
      return new Response(file.body, {
        headers: {
          ...safeHeaders,
          "Content-Type": type === "pdf" ? "application/pdf" : docxType,
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
        },
      });
    }

    let raw: unknown;
    try {
      const data = await readFinanceBody(request);
      if (!data) return failure("Solicitação muito longa.", 413);
      raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data));
    } catch {
      return failure("Confira os dados do contrato.", 400);
    }
    const parsed = requestSchema.safeParse(raw);
    if (!parsed.success) return failure("Confira os dados do contrato.", 400);
    const body = parsed.data;
    if (body.action === "cancel") {
      const contract = await record("cancel", { id: body.id, reason: body.reason });
      return result({ contract });
    }
    const { data: version } = await client
      .from("contract_template_versions")
      .select(
        "id,status,source_file,fields_schema,placeholder_mapping,contract_templates!inner(status)",
      )
      .eq("id", body.templateVersionId)
      .eq("status", "ativo")
      .eq("contract_templates.status", "ativo")
      .maybeSingle();
    if (!version) return failure("Modelo ativo indisponível.", 404);
    if (body.action === "preview") return result({ preview: buildPreviewText(body.snapshot) });
    const missing = fieldSchema
      .parse(version.fields_schema)
      .filter(
        (field) => field.required && !String(getPathValue(body.snapshot, field.key) ?? "").trim(),
      )
      .map((field) => field.label ?? field.key);
    if (missing.length) return result({ error: "Preencha os campos obrigatórios.", missing }, 400);
    const values = {
      template_version_id: version.id,
      counterparty_name: body.snapshot.partner.legal_name,
      counterparty_document: normalizeDocument(body.snapshot.partner.document),
      data_snapshot: body.snapshot,
    };
    if (body.action === "draft") return result({ contract: await record("draft", values) });
    const configuredMapping = version.placeholder_mapping;
    const mapping = replacements.parse(
      configuredMapping && Object.keys(configuredMapping).length === 0 ? [] : configuredMapping,
    );
    const template = await loadTemplate(version.source_file);
    const generated = await generateContractDocx(template, mapping, body.snapshot);
    const { data: number } = await client.rpc("next_contract_number");
    if (typeof number !== "string" || !/^FCC-CTR-\d{4}-\d{6}$/.test(number))
      throw new Error("Number unavailable");
    const filename = `Contrato_Parceria_${sanitizeFilename(values.counterparty_name)}_${number}.docx`;
    const path = `contratos/${number}/${filename}`;
    await publishDocument(path, number, generated);
    return result({
      contract: await record("generate", {
        ...values,
        contract_number: number,
        docx_file: path,
        docx_filename: filename,
      }),
    });
  } catch {
    return failure("Não foi possível concluir a operação de contratos. Tente novamente.", 503);
  }
}
