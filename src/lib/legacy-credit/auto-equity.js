import { runProductSimulation as runSimulation } from "./amortization.ts";
const AUTO_EQUITY_PRODUCT_CODE = "AUTO_EQUITY";
const AUTO_EQUITY_PRODUCT_NAME = "Auto Equity — Crédito com Garantia de Veículo";
const AUTO_EQUITY_MAX_LTV = 90;
const AUTO_EQUITY_MAX_VEHICLE_AGE = 17;
const AUTO_EQUITY_MAX_ARMORED_AGE = 6;
const AUTO_EQUITY_MAX_PCD_AGE = 5;
const AUTO_EQUITY_MIN_PAID_PERCENT = 20;
const AUTO_EQUITY_FIPE_PROVIDER = "Tabela FIPE - Parallelum";
const BRAND_ALIASES = {
  audi: "Audi",
  bmw: "BMW",
  "caoa chery": "CAOA Chery",
  chery: "CAOA Chery",
  chevrolet: "Chevrolet",
  "gm chevrolet": "Chevrolet",
  "gm-chevrolet": "Chevrolet",
  "gm - chevrolet": "Chevrolet",
  citroen: "Citroën",
  citroën: "Citroën",
  chrysler: "Chrysler",
  fiat: "FIAT",
  ford: "Ford",
  honda: "Honda",
  hyundai: "Hyundai",
  jeep: "Jeep",
  kia: "Kia",
  "mercedes benz": "Mercedes-Benz",
  "mercedes-benz": "Mercedes-Benz",
  "mercedes bens": "Mercedes-Benz",
  mini: "MINI",
  mitsubishi: "Mitsubishi",
  nissan: "Nissan",
  peugeot: "Peugeot",
  renault: "Renault",
  suzuki: "Suzuki",
  toyota: "Toyota",
  volkswagen: "Volkswagen",
  "volks wagen": "Volkswagen",
  volkswagem: "Volkswagen",
  volks: "Volkswagen",
  vw: "Volkswagen",
  "vw volkswagen": "Volkswagen",
  "vw - volkswagen": "Volkswagen",
};
const AUTO_EQUITY_ACCEPTED_BRANDS = [
  "FIAT",
  "Chevrolet",
  "Ford",
  "Hyundai",
  "Honda",
  "Toyota",
  "Volkswagen",
  "Citroën",
  "Peugeot",
  "Audi",
  "BMW",
  "Chrysler",
  "Jeep",
  "Kia",
  "Mitsubishi",
  "MINI",
  "Mercedes-Benz",
  "Nissan",
  "Renault",
  "Suzuki",
  "CAOA Chery",
];
function simplifyText(value) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}
function normalizeAutoEquityBrandName(value) {
  const simplified = simplifyText(value);
  return Object.hasOwn(BRAND_ALIASES, simplified) ? BRAND_ALIASES[simplified] : null;
}
function isAutoEquityBrandAccepted(value) {
  const normalized = normalizeAutoEquityBrandName(value);
  return normalized ? AUTO_EQUITY_ACCEPTED_BRANDS.includes(normalized) : false;
}
function getAutoEquityMaxVehicleAge({ isArmored, isPcd }) {
  if (isPcd) return AUTO_EQUITY_MAX_PCD_AGE;
  if (isArmored) return AUTO_EQUITY_MAX_ARMORED_AGE;
  return AUTO_EQUITY_MAX_VEHICLE_AGE;
}
function parseVehicleModelYear(value) {
  const text = String(value ?? "");
  const match = text.match(/\b(19|20)\d{2}\b/);
  return match ? Number(match[0]) : 0;
}
function getAutoEquityBaseModelName(value) {
  const clean = value
    .replace(/\s+/g, " ")
    .replace(/\s*-\s*/g, " ")
    .trim();
  const tokens = clean.split(" ").filter(Boolean);
  if (tokens.length === 0) return "";
  const first = tokens[0];
  const second = tokens[1] ?? "";
  const twoWordModels = new Set([
    "grand cherokee",
    "renegade longitude",
    "classe a",
    "classe b",
    "classe c",
    "classe e",
    "classe s",
    "tiggo 2",
    "tiggo 3",
    "tiggo 5",
    "tiggo 5x",
    "tiggo 7",
    "tiggo 8",
  ]);
  const twoWords = `${first} ${second}`.toLowerCase();
  if (twoWordModels.has(twoWords)) {
    return `${first} ${second}`;
  }
  return first;
}
function isAutoEquityYearEligible(year, options = {}, currentYear = new Date().getFullYear()) {
  const modelYear = parseVehicleModelYear(year);
  if (!modelYear) return false;
  const minYear = currentYear - getAutoEquityMaxVehicleAge(options);
  return modelYear >= minYear && modelYear <= currentYear + 1;
}
function calculateAutoEquityPaidPercent(originalFinancedAmount, outstandingBalance) {
  if (!originalFinancedAmount || originalFinancedAmount <= 0) return 0;
  const paid = Math.max(originalFinancedAmount - Math.max(outstandingBalance, 0), 0);
  return Math.min((paid / originalFinancedAmount) * 100, 100);
}
const AUTO_EQUITY_CONDITIONS = [];
function calculateAutoEquityPotential(vehicleValue) {
  return vehicleValue > 0 ? vehicleValue * (AUTO_EQUITY_MAX_LTV / 100) : 0;
}
function calculateAutoEquityScenarios({
  requestedAmount,
  vehicleValue,
  conditions = AUTO_EQUITY_CONDITIONS,
}) {
  if (!requestedAmount || !vehicleValue) return [];
  return conditions
    .filter((condition) => {
      const ltv = (requestedAmount / vehicleValue) * 100;
      return (
        condition.ativo &&
        condition.produto === AUTO_EQUITY_PRODUCT_CODE &&
        requestedAmount >= condition.valorMinimo &&
        requestedAmount <= condition.valorMaximo &&
        ltv <= condition.ltv
      );
    })
    .map((condition) => {
      const result = runSimulation({
        calcType: condition.tipoAmortizacao,
        loanValue: requestedAmount,
        emissionCostPct: 0,
        rateMonth: condition.taxa,
        months: condition.prazo,
        gracePeriodMonths: condition.carencia,
        seguroMipRate: 0,
        seguroDfi: 0,
        taxaAdm: 0,
      });
      const firstPaymentIdx = condition.carencia + 1;
      return {
        condition,
        result,
        firstInstallment: result.rows[firstPaymentIdx]?.installment ?? 0,
        lastInstallment: result.rows[result.rows.length - 1]?.installment ?? 0,
        ltv: (requestedAmount / vehicleValue) * 100,
      };
    });
}
export {
  AUTO_EQUITY_PRODUCT_CODE,
  AUTO_EQUITY_PRODUCT_NAME,
  AUTO_EQUITY_MAX_LTV,
  AUTO_EQUITY_MIN_PAID_PERCENT,
  AUTO_EQUITY_FIPE_PROVIDER,
  AUTO_EQUITY_CONDITIONS,
  normalizeAutoEquityBrandName,
  isAutoEquityBrandAccepted,
  parseVehicleModelYear,
  getAutoEquityBaseModelName,
  getAutoEquityMaxVehicleAge,
  isAutoEquityYearEligible,
  calculateAutoEquityPaidPercent,
  calculateAutoEquityPotential,
  calculateAutoEquityScenarios,
};
