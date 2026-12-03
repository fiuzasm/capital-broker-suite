const VEHICLE_FINANCING_PRODUCT_NAME = "Financiamento de Automóvel";
const VEHICLE_FINANCING_DEFAULT_CONFIG = {
  bankReference: "Itaú",
  annualInterestRate: 11.9,
  monthlyInterestRate: annualToMonthlyRate(11.9),
  annualInterestRateOptions: [11.9, 13.9, 15.9, 17.9, 19.9],
  maxTermMonths: 60,
  availableTerms: [12, 24, 36, 48, 60],
  observations: "Taxa sujeita à análise e aprovação de crédito da instituição financeira.",
  disclaimer:
    "Simulação meramente indicativa. Valores, taxas, prazos, CET e condições estão sujeitos à análise de crédito e às condições vigentes da instituição financeira no momento da contratação.",
};
function annualToMonthlyRate(annualRate) {
  if (!Number.isFinite(annualRate) || annualRate < 0) return 0;
  return (Math.pow(1 + annualRate / 100, 1 / 12) - 1) * 100;
}
function monthlyToAnnualRate(monthlyRate) {
  if (!Number.isFinite(monthlyRate) || monthlyRate < 0) return 0;
  return (Math.pow(1 + monthlyRate / 100, 12) - 1) * 100;
}
function calculatePriceInstallment(principal, monthlyRate, termMonths) {
  if (!Number.isFinite(principal) || principal <= 0) return 0;
  if (!Number.isFinite(termMonths) || termMonths <= 0) return 0;
  const rate = monthlyRate / 100;
  if (!rate) return principal / termMonths;
  return (principal * rate) / (1 - Math.pow(1 + rate, -termMonths));
}
function calculateVehicleFinancing(input) {
  const vehicleValue = Math.max(input.purchasePrice || input.fipeDetail?.priceValue || 0, 0);
  const fipeValue = Math.max(input.fipeDetail?.priceValue ?? 0, 0);
  const downPayment = Math.min(Math.max(input.downPayment, 0), vehicleValue);
  const financedAmount = Math.max(vehicleValue - downPayment, 0);
  const downPaymentPercentage = vehicleValue > 0 ? (downPayment / vehicleValue) * 100 : 0;
  const financedPercentage = vehicleValue > 0 ? (financedAmount / vehicleValue) * 100 : 0;
  const installmentAmount = calculatePriceInstallment(
    financedAmount,
    input.monthlyInterestRate,
    input.termMonths,
  );
  const totalInstallments = installmentAmount * input.termMonths;
  const totalCost = downPayment + totalInstallments;
  const totalInterest = Math.max(totalInstallments - financedAmount, 0);
  return {
    vehicleValue,
    fipeValue,
    downPaymentPercentage,
    financedAmount,
    financedPercentage,
    termMonths: input.termMonths,
    annualInterestRate: input.annualInterestRate,
    monthlyInterestRate: input.monthlyInterestRate,
    installmentAmount,
    totalInstallments,
    totalCost,
    totalInterest,
    cetLabel: "Disponível após análise da instituição financeira",
  };
}
function calculateVehicleFinancingScenarios(input, terms) {
  return terms.map((termMonths) => ({
    ...calculateVehicleFinancing({
      ...input,
      termMonths,
    }),
    label: `${termMonths}x`,
  }));
}
function validateVehicleFinancing(input) {
  const errors = [];
  const vehicleValue = input.purchasePrice || input.fipeDetail?.priceValue || 0;
  if (!input.vehicleBrandId) errors.push("Selecione a marca do veículo.");
  if (!input.vehicleModel) errors.push("Selecione o modelo do veículo.");
  if (!input.vehicleModelId) errors.push("Selecione a versão do veículo.");
  if (!input.vehicleYearId || !input.fipeDetail)
    errors.push("Selecione o ano para consultar a FIPE.");
  if (vehicleValue <= 0) errors.push("Informe o valor do veículo.");
  if (input.downPayment < 0) errors.push("A entrada não pode ser negativa.");
  if (input.downPayment > vehicleValue)
    errors.push("A entrada não pode ser maior que o valor do veículo.");
  if (vehicleValue - input.downPayment <= 0)
    errors.push("O valor financiado deve ser maior que zero.");
  if (input.termMonths <= 0) errors.push("Selecione um prazo válido.");
  if (input.monthlyInterestRate < 0 || input.annualInterestRate < 0) {
    errors.push("A taxa não pode ser negativa.");
  }
  return errors;
}
export {
  VEHICLE_FINANCING_PRODUCT_NAME,
  VEHICLE_FINANCING_DEFAULT_CONFIG,
  annualToMonthlyRate,
  monthlyToAnnualRate,
  calculateVehicleFinancing,
  calculateVehicleFinancingScenarios,
  validateVehicleFinancing,
};
