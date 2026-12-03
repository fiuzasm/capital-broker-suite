import type { ZodType } from "zod";
export const CONSENT_TEXT_VERSION: string;
export const financingSimulationConfig: {
  annualEffectiveRatePercent: number;
  maxTermMonths: number;
  incomeCommitmentPercent: number;
  settingsUpdatedAt: string;
};
export const financingLeadSchema: ZodType<{
  full_name: string;
  whatsapp: string;
  email?: string | null;
  journey_type: string;
  property_selected: boolean;
  purchase_timeline: string;
  property_value: number;
  down_payment: number;
  term_months: number;
  financing_amount: number;
  property_city: string;
  property_state: string;
  monthly_family_income: number;
  best_contact_time: string;
  consent_accepted: boolean;
  submission_id: string;
  simulation_id: string;
  website?: string | null;
  [key: string]: unknown;
}>;
export function calculateFinancingSimulation(input: {
  propertyValue: number;
  downPayment: number;
  termMonths: number;
  annualEffectiveRatePercent: number;
  amortizationSystem: "price";
  incomeCommitmentPercent: number;
  simulationId: string;
}): {
  errors: string[];
  financingAmount: number;
  annualRate: number;
  monthlyRate: number;
  estimatedPayment: number;
  estimatedFirstPayment: number;
  estimatedLastPayment: number | null;
  suggestedIncome: number;
  settingsUpdatedAt: string;
  disclaimerVersion: string;
};
