import { createHmac } from "node:crypto";
import { z } from "zod";
import { financeRpc } from "@/lib/credit-integration/service.server";
import { readFinanceBody } from "@/lib/credit-integration/protocol";
import {
  calculateFinancingSimulation,
  CONSENT_TEXT_VERSION,
  financingLeadSchema,
  financingSimulationConfig,
} from "./financing.js";

type Channel = "credit" | "financing" | "prospect";
const text = (length: number) => z.string().trim().min(1).max(length);
const phone = text(30)
  .transform((value) => value.replace(/\D/g, ""))
  .pipe(z.string().regex(/^(55)?[1-9]\d\d{8,9}$/));
const money = z.number().finite().min(0).max(999_999_999);
const utm = z.object({
  utm_source: text(160).nullish(),
  utm_medium: text(160).nullish(),
  utm_campaign: text(160).nullish(),
  utm_term: text(160).nullish(),
  utm_content: text(160).nullish(),
});
const credit = z
  .object({
    full_name: text(160).refine((value) => /\S+\s+\S+/.test(value)),
    whatsapp: phone,
    city_state: text(150),
    client_type: z.enum(["PF", "PJ"]),
    desired_credit: money.positive(),
    credit_purpose: text(80),
    has_property: z.enum(["sim", "nao", "terceiro"]),
    property_value: money.nullish(),
    monthly_income_range: text(100),
    best_contact_time: text(80),
    consent: z.literal(true),
    utm: utm.optional(),
  })
  .refine((value) => value.has_property === "nao" || (value.property_value ?? 0) > 0);
const prospect = z.object({
  full_name: text(150).min(3),
  phone,
  email: text(160)
    .email()
    .transform((value) => value.toLowerCase()),
  city: text(100),
  state: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/),
  role: text(100),
  property_clients: text(100),
  has_potential_client: text(100),
  qualification_interest: text(160),
  lgpd_consent: z.literal(true),
  privacy_consent: z.literal(true),
  website: z.literal("").optional(),
});
const json = (body: object, status: number, extra?: Record<string, string>) =>
  Response.json(body, {
    status,
    headers: { "cache-control": "no-store", "x-content-type-options": "nosniff", ...extra },
  });
const bad = () => json({ error: "Confira os dados e confirme a autorização para envio." }, 400);

function prepare(channel: Channel, value: unknown) {
  if (channel === "credit") {
    const data = credit.parse(value);
    const hasProperty = { sim: "Sim", nao: "Não", terceiro: "Em nome de outra pessoa" }[
      data.has_property
    ];
    return {
      stable: data,
      payload: {},
      crm: {
        client_name: data.full_name,
        phone: data.whatsapp,
        city: data.city_state,
        client_type: data.client_type,
        desired_credit: data.desired_credit,
        property_value: data.property_value,
        credit_purpose: data.credit_purpose,
        public_has_property: hasProperty,
        public_monthly_income_range: data.monthly_income_range,
        public_best_contact_time: data.best_contact_time,
        public_consent: true,
        public_capture: { ...data.utm, source: "/credito" },
        ...data.utm,
      },
    };
  }
  if (channel === "prospect") {
    const data = prospect.parse(value);
    return {
      stable: data,
      crm: {},
      payload: {
        full_name: data.full_name,
        email: data.email,
        phone: data.phone,
        city: `${data.city}/${data.state}`,
        partner_role: data.role,
        property_clients: data.property_clients,
        has_potential_client: data.has_potential_client,
        principal_interesse: data.qualification_interest,
        lgpd_consent: true,
        privacy_consent: true,
        submission_page: "/seja-parceiro",
      },
    };
  }
  const data = financingLeadSchema.parse(value);
  if (
    data.website ||
    !money.positive().safeParse(data.property_value).success ||
    !money.positive().safeParse(data.monthly_family_income).success ||
    data.full_name.length > 160
  )
    throw Error("invalid");
  const result = calculateFinancingSimulation({
    propertyValue: data.property_value,
    downPayment: data.down_payment,
    termMonths: data.term_months,
    annualEffectiveRatePercent: financingSimulationConfig.annualEffectiveRatePercent,
    amortizationSystem: "price",
    incomeCommitmentPercent: financingSimulationConfig.incomeCommitmentPercent,
    simulationId: data.simulation_id,
  });
  if (result.errors.length || Math.abs(result.financingAmount - data.financing_amount) >= 0.01)
    throw Error("invalid");
  const {
    landing_page: _page,
    form_started_at: _started,
    simulated_at: _at,
    lgpd_timestamp: _lgpd,
    ...stableInput
  } = data;
  const publicAttribution = utm.parse(data);
  const payload = {
    ...stableInput,
    ...publicAttribution,
    landing_page: "/financiamento-imobiliario",
    consent_text_version: CONSENT_TEXT_VERSION,
    lead_temperature:
      data.property_selected && ["30_days", "30_90_days"].includes(data.purchase_timeline)
        ? "hot"
        : data.purchase_timeline === "3_6_months"
          ? "warm"
          : "nurture",
    amortization_system: "price",
    annual_reference_rate: result.annualRate,
    monthly_reference_rate: result.monthlyRate,
    estimated_payment: result.estimatedPayment,
    estimated_first_payment: result.estimatedFirstPayment,
    estimated_last_payment: result.estimatedLastPayment,
    suggested_monthly_income: result.suggestedIncome,
    simulation_settings_updated_at: result.settingsUpdatedAt,
    simulation_disclaimer_version: result.disclaimerVersion,
    simulated_at: new Date().toISOString(),
    accepted_simulation: true,
  };
  return {
    stable: stableInput,
    payload,
    crm: {
      client_name: data.full_name,
      phone: data.whatsapp,
      city: `${data.property_city}/${data.property_state}`,
      client_type: "PF",
      desired_credit: result.financingAmount,
      property_value: data.property_value,
      monthly_income: data.monthly_family_income,
      credit_purpose: "comprar_imovel",
      public_consent: true,
      public_best_contact_time: data.best_contact_time,
      public_capture: {
        submission_id: data.submission_id,
        source: "/financiamento-imobiliario",
        email: data.email ?? null,
        term_months: data.term_months,
        property_selected: data.property_selected,
        purchase_timeline: data.purchase_timeline,
      },
      ...publicAttribution,
    },
  };
}

export async function captureLegacy(request: Request, channel: Channel) {
  const url = new URL(request.url);
  if (request.headers.get("origin") !== url.origin)
    return json({ error: "Origem não autorizada." }, 403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return bad();
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) return json({ error: "Atendimento temporariamente indisponível." }, 503);
  let parsed: ReturnType<typeof prepare>;
  try {
    const body = await readFinanceBody(request);
    if (!body) return json({ error: "Solicitação muito longa." }, 413);
    parsed = prepare(channel, JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)));
  } catch {
    return bad();
  }
  const hmac = (purpose: string, value: string) =>
    createHmac("sha256", secret).update(`legacy-acquisition:${purpose}:${value}`).digest("hex");
  const date = new Date().toISOString().slice(0, 10);
  const content = JSON.stringify(parsed.stable);
  const requestKey = request.headers.get("idempotency-key");
  if (requestKey && !/^[A-Za-z0-9_-]{8,80}$/.test(requestKey)) return bad();
  const forwarded = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  try {
    const receipt = await financeRpc("legacy_acquisition_submit", {
      p_channel: channel,
      p_key: hmac("request", requestKey ?? date + ":" + content),
      p_hash: hmac("body", content),
      p_client: hmac("rate", date + ":" + forwarded),
      p_payload: parsed.payload,
      p_crm: parsed.crm,
    });
    if (receipt?.ok === true) return json(receipt, 201);
    if (typeof receipt?.retry === "number")
      return json({ error: "Aguarde antes de tentar novamente." }, 429, {
        "retry-after": String(receipt.retry),
      });
  } catch (error) {
    if (error instanceof Error && ["PT409", "23505"].includes(error.message)) {
      return json(
        { error: "O protocolo já foi usado. Atualize a página para iniciar outro atendimento." },
        409,
      );
    }
  }
  return json({ error: "Não foi possível receber a solicitação agora." }, 503);
}
