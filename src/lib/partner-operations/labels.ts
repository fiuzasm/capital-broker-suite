import type { commissionStates, opportunityStates, products } from "./contract";

export const partnerProducts: Record<(typeof products)[number], string> = {
  home_equity: "Home Equity",
  real_estate_purchase_financing: "Financiamento imobiliário",
};
export const partnerOpportunityStatus: Record<(typeof opportunityStates)[number], string> = {
  requested: "Crédito solicitado",
  analysis: "Crédito em análise",
  proposal: "Proposta apresentada",
  approved: "Crédito aprovado",
  contracted: "Operação contratada",
  disbursed: "Crédito desembolsado",
  revenue_recognized: "Receita reconhecida",
  revenue_received: "Receita recebida",
  cancelled: "Operação cancelada",
  revenue_reversed: "Receita estornada",
};
export const partnerCommissionStatus: Record<(typeof commissionStates)[number], string> = {
  estimated: "Estimada",
  recognized: "Reconhecida",
  awaiting_condition: "Aguardando condição de pagamento",
  payable: "Disponível para pagamento",
  payment_review: "Pagamento em análise",
  paid: "Paga",
  disputed: "Contestada",
  cancelled: "Cancelada",
  reversed: "Estornada",
};
