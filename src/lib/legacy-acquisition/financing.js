import { z } from "zod";
const { coerce } = z;
const env = import.meta.env ?? {};
const financingSimulationConfig = {
  annualEffectiveRatePercent: parseConfigNumber(
    env?.VITE_FINANCING_ANNUAL_REFERENCE_RATE_PERCENT,
    11.5,
  ),
  amortizationSystem: parseAmortizationSystem(env?.VITE_FINANCING_AMORTIZATION_SYSTEM, "sac"),
  maxTermMonths: parseConfigNumber(env?.VITE_FINANCING_MAX_TERM_MONTHS, 420),
  incomeCommitmentPercent: parseConfigNumber(env?.VITE_FINANCING_INCOME_COMMITMENT_PERCENT, 30),
  settingsUpdatedAt: env?.VITE_FINANCING_SETTINGS_UPDATED_AT || "2026-09-02",
  disclaimerVersion: env?.VITE_FINANCING_DISCLAIMER_VERSION || "financing-simulation-v1",
};
function annualEffectiveToMonthlyRate(annualEffectiveRatePercent) {
  if (!Number.isFinite(annualEffectiveRatePercent) || annualEffectiveRatePercent < 0) {
    return 0;
  }
  return Math.pow(1 + annualEffectiveRatePercent / 100, 1 / 12) - 1;
}
function calculateFinancingSimulation(input) {
  const propertyValue = normalizeMoney(input.propertyValue);
  const downPayment = normalizeMoney(input.downPayment);
  const termMonths = Math.trunc(input.termMonths);
  const financingAmount = normalizeMoney(propertyValue - downPayment);
  const annualRate = Math.max(0, normalizeMoney(input.annualEffectiveRatePercent));
  const monthlyRate = annualEffectiveToMonthlyRate(annualRate);
  const system = parseAmortizationSystem(input.amortizationSystem, "sac");
  const incomeCommitmentPercent = Math.max(1, input.incomeCommitmentPercent ?? 30);
  const errors = [];
  if (propertyValue <= 0) errors.push("Informe um valor de imóvel maior que zero.");
  if (downPayment < 0) errors.push("A entrada não pode ser negativa.");
  if (downPayment > propertyValue) errors.push("A entrada não pode ser maior que o imóvel.");
  if (financingAmount <= 0) errors.push("O valor a financiar precisa ser maior que zero.");
  if (!Number.isFinite(termMonths) || termMonths <= 0) errors.push("Escolha um prazo válido.");
  let estimatedPayment = 0;
  let estimatedFirstPayment = 0;
  let estimatedLastPayment = null;
  if (!errors.length) {
    if (system === "price") {
      estimatedPayment = calculatePricePayment(financingAmount, monthlyRate, termMonths);
      estimatedFirstPayment = estimatedPayment;
    } else {
      const monthlyAmortization = financingAmount / termMonths;
      estimatedFirstPayment = monthlyAmortization + financingAmount * monthlyRate;
      estimatedLastPayment = monthlyAmortization + monthlyAmortization * monthlyRate;
      estimatedPayment = estimatedFirstPayment;
    }
  }
  const suggestedIncome =
    estimatedPayment > 0 ? estimatedPayment / (incomeCommitmentPercent / 100) : 0;
  return {
    simulationId: input.simulationId || createSimulationId(),
    propertyValue,
    downPayment,
    financingAmount,
    termMonths,
    termYears: termMonths > 0 ? termMonths / 12 : 0,
    annualRate,
    monthlyRate,
    amortizationSystem: system,
    estimatedPayment: roundMoney(estimatedPayment),
    estimatedFirstPayment: roundMoney(estimatedFirstPayment),
    estimatedLastPayment:
      estimatedLastPayment === null ? null : roundMoney(Math.max(estimatedLastPayment, 0)),
    suggestedIncome: roundMoney(suggestedIncome),
    incomeCommitmentPercent,
    settingsUpdatedAt: input.settingsUpdatedAt || financingSimulationConfig.settingsUpdatedAt,
    disclaimerVersion: input.disclaimerVersion || financingSimulationConfig.disclaimerVersion,
    simulatedAt: input.simulatedAt || new Date().toISOString(),
    errors,
  };
}
function createSimulationId() {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().split("-")[0]
      : Math.random().toString(36).slice(2, 10);
  return `SIM-${new Date().getFullYear()}-${random.toUpperCase()}`;
}
function calculatePricePayment(principal, monthlyRate, termMonths) {
  if (termMonths <= 0) return 0;
  if (monthlyRate === 0) return principal / termMonths;
  const factor = Math.pow(1 + monthlyRate, termMonths);
  return (principal * monthlyRate * factor) / (factor - 1);
}
function normalizeMoney(value) {
  return Number.isFinite(value) ? value : 0;
}
function roundMoney(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}
function parseConfigNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}
function parseAmortizationSystem(value, fallback) {
  return value?.toLowerCase() === "price" ? "price" : fallback;
}
const CONSENT_TEXT_VERSION = "financing-real-estate-v1";
const FINANCING_WHATSAPP = /^55[0-9]{10,11}$/.test(env.VITE_LEGACY_FINANCING_CONTACT ?? "")
  ? env.VITE_LEGACY_FINANCING_CONTACT
  : "";
const financingLeadSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .regex(/\S+\s+\S+/, "Informe nome e sobrenome."),
    whatsapp: z
      .string()
      .transform(onlyDigits$1)
      .pipe(z.string().regex(/^(?:55)?[1-9]{2}9?\d{8}$/, "Informe um WhatsApp brasileiro válido.")),
    email: z
      .string()
      .trim()
      .email("Informe um e-mail válido.")
      .max(160)
      .optional()
      .nullable()
      .or(z.literal("").transform(() => null)),
    journey_type: z.enum(["property_selected", "buying_power"]),
    property_selected: z.boolean(),
    purchase_timeline: z.enum(["30_days", "30_90_days", "3_6_months", "over_6_months", "unknown"]),
    property_purpose: z.enum(["housing", "investment", "commercial_use"]),
    property_type: z.enum(["residential", "commercial"]),
    property_condition: z.enum(["new", "used", "under_construction", "undefined"]),
    property_status: z.enum(["selected", "choosing", "researching"]).optional().nullable(),
    property_neighborhood: optionalText(120),
    property_category: optionalText(80),
    property_value: coerce.number().positive("Informe o valor aproximado do imóvel."),
    down_payment: coerce.number().min(0, "A entrada não pode ser negativa."),
    financing_amount: coerce.number().positive("Informe o valor pretendido para financiamento."),
    term_months: coerce.number().int().positive().max(financingSimulationConfig.maxTermMonths),
    term_years: coerce.number().positive(),
    amortization_system: z.enum(["sac", "price"]),
    annual_reference_rate: coerce.number().min(0),
    monthly_reference_rate: coerce.number().min(0),
    estimated_payment: coerce.number().min(0),
    estimated_first_payment: coerce.number().min(0),
    estimated_last_payment: coerce.number().min(0).optional().nullable(),
    suggested_monthly_income: coerce.number().min(0),
    estimated_income_commitment: coerce.number().min(0).optional().nullable(),
    simulation_settings_updated_at: z.string().trim().min(4),
    simulation_disclaimer_version: z.string().trim().min(3),
    simulation_id: z.string().trim().min(8).max(80),
    simulated_at: z.string().trim().min(8),
    accepted_simulation: z.literal(true, {
      errorMap: () => ({
        message: "Confirme a simulação para continuar.",
      }),
    }),
    form_started_at: z.string().trim().min(8).optional().nullable(),
    property_city: z.string().trim().min(2, "Informe a cidade do imóvel.").max(100),
    property_state: z.string().trim().min(2, "Informe o estado do imóvel.").max(2),
    has_fgts: z.enum(["yes", "no", "unknown"]),
    monthly_family_income: coerce.number().positive("Informe a renda familiar aproximada."),
    work_profile: z.enum([
      "employee",
      "public_servant",
      "self_employed",
      "business_owner",
      "liberal_professional",
      "other",
    ]),
    combine_income: z.enum(["yes", "no", "unknown"]),
    previous_simulation: z.enum(["yes", "no"]),
    purchase_proposal_in_progress: z.enum(["yes", "no"]),
    best_contact_time: z.enum(["morning", "afternoon", "night", "anytime"]),
    consent_accepted: z.literal(true, {
      errorMap: () => ({
        message: "O aceite é necessário para enviar a solicitação.",
      }),
    }),
    consent_text_version: z.string().default(CONSENT_TEXT_VERSION),
    lgpd_timestamp: z.string().trim().min(8).optional().nullable(),
    source: z.string().trim().max(80).default("site"),
    landing_page: z.string().trim().max(500).optional().nullable(),
    utm_source: optionalText(120),
    utm_medium: optionalText(120),
    utm_campaign: optionalText(160),
    utm_content: optionalText(160),
    utm_term: optionalText(160),
    gclid: optionalText(180),
    fbclid: optionalText(180),
    campaign_id: optionalText(180),
    adset_id: optionalText(180),
    ad_id: optionalText(180),
    creative_id: optionalText(180),
    referrer: optionalText(500),
    submission_id: z.string().trim().min(8).max(80),
    website: z.string().trim().max(120).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.down_payment > data.property_value) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["down_payment"],
        message: "A entrada não pode ser maior que o valor do imóvel.",
      });
    }
    if (data.financing_amount > data.property_value) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["financing_amount"],
        message: "O valor financiado não pode ser maior que o valor do imóvel.",
      });
    }
  });
function onlyDigits$1(value) {
  return value.replace(/\D/g, "");
}
function sanitizeText(value, max = 500) {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
  return normalized ? normalized.slice(0, max) : null;
}
function optionalText(max) {
  return z.preprocess((value) => sanitizeText(value, max), z.string().nullable().optional());
}
function getLeadTemperature(journeyType, timeline) {
  if (journeyType === "property_selected" && ["30_days", "30_90_days"].includes(timeline)) {
    return "hot";
  }
  if (timeline === "3_6_months") return "warm";
  return "nurture";
}
function createSubmissionId() {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().split("-")[0]
      : Math.random().toString(36).slice(2, 10);
  return `FI-${new Date().getFullYear()}-${random.toUpperCase()}`;
}
export {
  financingLeadSchema,
  financingSimulationConfig,
  calculateFinancingSimulation,
  createSubmissionId,
  FINANCING_WHATSAPP,
  CONSENT_TEXT_VERSION,
  onlyDigits$1,
};
