import { runSimulation, type AmortizationRow, type SimulationParams } from "../amortization.ts";

function calculateCetMonthly(netValue: number, rows: AmortizationRow[]) {
  const payments = rows.filter((row) => row.installment > 0);
  if (netValue <= 0 || payments.length === 0) return 0;
  const presentValue = (rate: number) =>
    payments.reduce((total, row) => total + row.installment / Math.pow(1 + rate, row.n), 0);
  let low = 0;
  let high = 0.01;
  while (presentValue(high) > netValue && high < 100) high *= 2;
  if (presentValue(high) > netValue) return high * 100;
  for (let i = 0; i < 100; i++) {
    const middle = (low + high) / 2;
    if (presentValue(middle) > netValue) low = middle;
    else high = middle;
  }
  return ((low + high) / 2) * 100;
}

export function runProductSimulation(params: SimulationParams) {
  const result = runSimulation(params);
  const cet = calculateCetMonthly(result.netValue, result.rows).toFixed(2).replace(".", ",");
  return { ...result, cet };
}
