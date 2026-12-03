import {
  AUTO_EQUITY_PRODUCT_NAME,
  AUTO_EQUITY_MAX_LTV,
  AUTO_EQUITY_CONDITIONS,
} from "@/lib/legacy-credit/auto-equity.js";
import {
  VEHICLE_FINANCING_PRODUCT_NAME,
  VEHICLE_FINANCING_DEFAULT_CONFIG,
} from "@/lib/legacy-credit/vehicle-financing.js";
import {
  formatRateInput,
  monthlyToAnnualRate,
  annualToMonthlyRate,
  formatRateLabelValue,
  clamp,
} from "./format.js";
const REAL_ESTATE_FINANCING_MONTHLY_RATE = annualToMonthlyRate(11.5);
const CREDIT_PRODUCTS = [
  {
    key: "home_equity",
    name: "Crédito com garantia de imóveis",
    rateInput: "1,19",
    rateLabel: "1,19% a.m. + IPCA",
    correctionLabel: "Pós-fixado com IPCA",
    maxMonths: 240,
    maxGrace: 12,
    defaultMonths: 180,
    defaultBlocks: [
      {
        months: 120,
        gracePeriod: 0,
      },
      {
        months: 180,
        gracePeriod: 0,
      },
      {
        months: 240,
        gracePeriod: 0,
      },
    ],
    defaultCalcType: "price",
    rules: ["Prazo máximo de 240 meses.", "Taxa padrão de 1,19% a.m. + IPCA."],
  },
  {
    key: "auto_equity",
    name: AUTO_EQUITY_PRODUCT_NAME,
    rateInput: "",
    rateLabel: "Condições após análise",
    correctionLabel: "Garantia de veículo",
    maxMonths: 0,
    maxGrace: 0,
    defaultMonths: 0,
    defaultBlocks: [],
    defaultCalcType: "price",
    maxLtv: AUTO_EQUITY_MAX_LTV,
    hasCommercialConditions: AUTO_EQUITY_CONDITIONS.length > 0,
    rules: [
      "Crédito potencial de até 90% do valor do veículo.",
      "Taxa, prazo e parcela dependem das condições oficiais da instituição.",
      "Não representa aprovação automática de crédito.",
    ],
  },
  {
    key: "vehicle_financing",
    name: VEHICLE_FINANCING_PRODUCT_NAME,
    rateInput: "",
    rateLabel: "11,90% a.a.",
    correctionLabel: "Taxa sujeita à análise",
    maxMonths: VEHICLE_FINANCING_DEFAULT_CONFIG.maxTermMonths,
    maxGrace: 0,
    defaultMonths: 48,
    defaultBlocks: [],
    defaultCalcType: "price",
    rules: [
      "Banco de referência inicial: Itaú.",
      "Financiamento com Sistema Price.",
      "Taxa, CET e aprovação sujeitos à análise da instituição financeira.",
    ],
  },
  {
    key: "aval",
    name: "Crédito com aval",
    rateInput: "2,10",
    rateLabel: "2,10% a.m. pré-fixado",
    correctionLabel: "Pré-fixado",
    maxMonths: 48,
    maxGrace: 12,
    defaultMonths: 48,
    defaultBlocks: [
      {
        months: 12,
        gracePeriod: 0,
      },
      {
        months: 24,
        gracePeriod: 0,
      },
      {
        months: 48,
        gracePeriod: 0,
      },
    ],
    defaultCalcType: "price",
    rules: [
      "Somente empresas de Salvador e região metropolitana.",
      "Faturamento anual a partir de R$ 4,8 milhões.",
      "Até 48 parcelas e até 12 meses de carência.",
    ],
  },
  {
    key: "receivables",
    name: "Crédito com garantia de recebíveis",
    rateInput: "1,65",
    rateLabel: "1,65% a.m. + IPCA",
    correctionLabel: "Pós-fixado com IPCA",
    maxMonths: 60,
    maxGrace: 6,
    defaultMonths: 60,
    defaultBlocks: [
      {
        months: 12,
        gracePeriod: 0,
      },
      {
        months: 36,
        gracePeriod: 0,
      },
      {
        months: 60,
        gracePeriod: 0,
      },
    ],
    defaultCalcType: "price",
    rules: [
      "Empresa com faturamento anual a partir de R$ 1 milhão.",
      "Até 60 meses para pagar e até 6 meses de carência.",
    ],
  },
  {
    key: "real_estate_financing",
    name: "Financiamento imobiliário",
    rateInput: formatRateInput(REAL_ESTATE_FINANCING_MONTHLY_RATE, 4),
    rateLabel: "11,5% a.a.",
    correctionLabel: "Taxa anual equivalente",
    maxMonths: 420,
    maxGrace: 0,
    defaultMonths: 420,
    defaultBlocks: [
      {
        months: 180,
        gracePeriod: 0,
      },
      {
        months: 300,
        gracePeriod: 0,
      },
      {
        months: 420,
        gracePeriod: 0,
      },
    ],
    defaultCalcType: "price",
    maxLtv: 80,
    rules: ["Financia até 80% do valor do imóvel.", "Prazo máximo de 420 meses."],
  },
];
const getProduct = (key) =>
  CREDIT_PRODUCTS.find((product) => product.key === key) ?? CREDIT_PRODUCTS[0];
const getEffectiveGraceMax = (product, roleGraceMax) => Math.min(product.maxGrace, roleGraceMax);
const getCurrentRateLabel = (product, monthlyRate) => {
  const monthlyLabel = `${formatRateLabelValue(monthlyRate)}% a.m.`;
  if (product.key === "aval") {
    return `${monthlyLabel} pré-fixado`;
  }
  if (product.key === "real_estate_financing") {
    const cleanAnnualLabel = monthlyToAnnualRate(monthlyRate).toLocaleString("pt-BR", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 2,
    });
    return `${cleanAnnualLabel}% a.a.`;
  }
  if (product.correctionLabel.toLowerCase().includes("ipca")) {
    return `${monthlyLabel} + IPCA`;
  }
  return monthlyLabel;
};
const normalizeBlock = (block, product, effectiveGraceMax) => ({
  months: clamp(block.months || product.defaultMonths, 1, product.maxMonths),
  gracePeriod: clamp(block.gracePeriod || 0, 0, effectiveGraceMax),
});
export { CREDIT_PRODUCTS, getProduct, getEffectiveGraceMax, getCurrentRateLabel, normalizeBlock };
