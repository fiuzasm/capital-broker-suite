// Pré-análise automática da proposta
export type LeadInput = {
  property_value?: number | null;
  desired_credit?: number | null;
  monthly_income?: number | null;
  property_type?: string | null;
  property_paid_off?: boolean | null;
  client_type?: string | null;
  marital_status?: string | null;
  operation_type?: string | null;
};

export type DocReq = {
  doc_name: string;
  client_type: string | null;
  marital_status: string | null;
  property_status: string | null;
  operation_type: string | null;
  required: boolean;
  description?: string | null;
};

export type PreAnalysis = {
  ltv: number | null;             // % loan to value
  maxReleasable: number | null;   // valor máximo liberável (60% padrão CGI)
  docsCompletionPercent: number;  // % docs completos
  propertyEligible: boolean;
  score: number;                  // 0-100
  status: "aprovavel" | "atencao" | "inviavel";
  reasons: string[];
};

const MAX_LTV_DEFAULT = 60; // CGI padrão de mercado: 60%

export function computePreAnalysis(
  lead: LeadInput,
  requiredDocs: string[],
  uploadedDocNames: string[],
): PreAnalysis {
  const reasons: string[] = [];
  const propertyValue = Number(lead.property_value ?? 0);
  const desiredCredit = Number(lead.desired_credit ?? 0);
  const income = Number(lead.monthly_income ?? 0);

  // LTV
  let ltv: number | null = null;
  if (propertyValue > 0 && desiredCredit > 0) {
    ltv = Number(((desiredCredit / propertyValue) * 100).toFixed(2));
  }

  // Valor máximo liberável (60% padrão)
  const maxReleasable = propertyValue > 0 ? Math.round(propertyValue * (MAX_LTV_DEFAULT / 100)) : null;

  // Docs completion
  const totalReq = requiredDocs.length || 1;
  const present = requiredDocs.filter((d) =>
    uploadedDocNames.some((u) => u.toLowerCase().includes(d.toLowerCase()) || d.toLowerCase().includes(u.toLowerCase())),
  ).length;
  const docsCompletionPercent = Math.round((present / totalReq) * 100);

  // Elegibilidade do imóvel
  const eligibleTypes = ["casa", "apartamento", "comercial", "terreno"];
  const propertyEligible =
    !lead.property_type ||
    eligibleTypes.some((t) => lead.property_type!.toLowerCase().includes(t));
  if (!propertyEligible) reasons.push("Tipo de imóvel pode não ser aceito por todos os bancos");

  // Score (0-100)
  let score = 50;
  // LTV ideal: <= 50% (+25), <= 60% (+15), > 60% (-20)
  if (ltv !== null) {
    if (ltv <= 50) score += 25;
    else if (ltv <= 60) score += 15;
    else {
      score -= 20;
      reasons.push(`LTV ${ltv}% acima do limite recomendado (60%)`);
    }
  }
  // Comprometimento de renda: parcela estimada (CET ~1.2% a.m.) vs renda
  if (income > 0 && desiredCredit > 0) {
    const estParcela = desiredCredit * 0.012;
    const compromisso = (estParcela / income) * 100;
    if (compromisso <= 30) score += 15;
    else if (compromisso <= 40) score += 5;
    else {
      score -= 15;
      reasons.push(`Comprometimento de renda estimado em ${compromisso.toFixed(0)}% (acima de 40%)`);
    }
  } else if (income === 0) {
    reasons.push("Renda mensal não informada");
  }
  // Documentação
  if (docsCompletionPercent >= 90) score += 10;
  else if (docsCompletionPercent < 50) {
    score -= 10;
    reasons.push(`Documentação incompleta (${docsCompletionPercent}%)`);
  }
  // Imóvel quitado é melhor que alienado
  if (lead.property_paid_off) score += 5;

  score = Math.max(0, Math.min(100, score));

  let status: PreAnalysis["status"];
  if (score >= 70 && (ltv ?? 0) <= 60 && propertyEligible) status = "aprovavel";
  else if (score >= 45) status = "atencao";
  else status = "inviavel";

  return { ltv, maxReleasable, docsCompletionPercent, propertyEligible, score, status, reasons };
}

// Checklist inteligente: filtra requirements pelo perfil do lead
export function smartChecklist(reqs: DocReq[], lead: LeadInput): DocReq[] {
  const propertyStatus = lead.property_paid_off ? "quitado" : "alienado";
  return reqs.filter((r) => {
    if (!r.required) return false;
    if (r.client_type && r.client_type !== lead.client_type) return false;
    if (r.marital_status && r.marital_status !== lead.marital_status) return false;
    if (r.property_status && r.property_status !== propertyStatus) return false;
    if (r.operation_type && r.operation_type !== lead.operation_type) return false;
    return true;
  });
}

// Match de bancos por critérios
export type BankCriteria = {
  id: string;
  name: string;
  active: boolean;
  max_ltv: number | null;
  min_value: number | null;
  max_value: number | null;
  min_income: number | null;
  accepted_property_types: string[] | null;
  accepted_client_types: string[] | null;
  accepted_products: string[] | null;
  observations: string | null;
};

export type BankMatch = {
  bank: BankCriteria;
  score: number;        // 0-100
  passed: string[];
  failed: string[];
};

export function matchBanks(banks: BankCriteria[], lead: LeadInput, ltv: number | null): BankMatch[] {
  return banks
    .filter((b) => b.active)
    .map((b) => {
      const passed: string[] = [];
      const failed: string[] = [];
      let weight = 0;
      let total = 0;

      // LTV
      if (b.max_ltv != null) {
        total++;
        if (ltv == null || ltv <= b.max_ltv) {
          passed.push(`LTV ≤ ${b.max_ltv}%`);
          weight++;
        } else failed.push(`LTV ${ltv}% > ${b.max_ltv}%`);
      }
      // Valor mín
      if (b.min_value != null) {
        total++;
        if ((lead.desired_credit ?? 0) >= b.min_value) { passed.push(`Valor ≥ ${b.min_value}`); weight++; }
        else failed.push(`Valor abaixo do mínimo (${b.min_value})`);
      }
      // Valor máx
      if (b.max_value != null) {
        total++;
        if ((lead.desired_credit ?? 0) <= b.max_value) { passed.push(`Valor ≤ ${b.max_value}`); weight++; }
        else failed.push(`Valor acima do máximo (${b.max_value})`);
      }
      // Renda
      if (b.min_income != null) {
        total++;
        if ((lead.monthly_income ?? 0) >= b.min_income) { passed.push(`Renda ≥ ${b.min_income}`); weight++; }
        else failed.push(`Renda abaixo do mínimo`);
      }
      // Tipo de imóvel
      if (b.accepted_property_types?.length && lead.property_type) {
        total++;
        const ok = b.accepted_property_types.some((t) => lead.property_type!.toLowerCase().includes(t.toLowerCase()));
        if (ok) { passed.push(`Imóvel aceito`); weight++; }
        else failed.push(`Tipo de imóvel não aceito`);
      }
      // Tipo de cliente
      if (b.accepted_client_types?.length && lead.client_type) {
        total++;
        if (b.accepted_client_types.includes(lead.client_type)) { passed.push(`${lead.client_type} aceito`); weight++; }
        else failed.push(`${lead.client_type} não aceito`);
      }

      const score = total === 0 ? 50 : Math.round((weight / total) * 100);
      return { bank: b, score, passed, failed };
    })
    .sort((a, b) => b.score - a.score);
}

// SLA por etapa
export type StageSla = { stage: string; max_days: number; warning_days: number };
export type SlaStatus = "no_prazo" | "atencao" | "atrasado" | "sem_sla";

export function slaForLead(
  stage: string,
  lastChange: string | null | undefined,
  slas: StageSla[],
): { status: SlaStatus; daysInStage: number; sla?: StageSla } {
  const sla = slas.find((s) => s.stage === stage);
  if (!sla || !lastChange) return { status: "sem_sla", daysInStage: 0, sla };
  const days = Math.floor((Date.now() - new Date(lastChange).getTime()) / (1000 * 60 * 60 * 24));
  let status: SlaStatus;
  if (days >= sla.max_days) status = "atrasado";
  else if (days >= sla.warning_days) status = "atencao";
  else status = "no_prazo";
  return { status, daysInStage: days, sla };
}
