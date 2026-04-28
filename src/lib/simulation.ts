// Cálculos de simulação de crédito com garantia de imóvel (CGI)

export type AmortizationType = "PRICE" | "SAC";

export type SimulationInput = {
  propertyValue: number;
  creditAmount: number;
  termMonths: number;
  monthlyRate: number; // ex.: 1.19 (% ao mês)
  amortization: AmortizationType;
  insuranceMonthly?: number; // seguro mensal estimado (DFI/MIP)
  adminFeeMonthly?: number;  // tarifa de administração mensal
};

export type InstallmentRow = {
  n: number;
  installment: number;   // parcela total (juros + amortização + extras)
  interest: number;
  amortization: number;
  balance: number;
};

export type SimulationResult = {
  ltv: number;                    // %
  firstInstallment: number;
  lastInstallment: number;
  totalPaid: number;
  totalInterest: number;
  annualRate: number;             // % a.a. equivalente
  cetAnnual: number;              // % CET aproximado
  schedule: InstallmentRow[];
  amortization: AmortizationType;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function simulate(input: SimulationInput): SimulationResult {
  const {
    propertyValue, creditAmount, termMonths,
    monthlyRate, amortization,
    insuranceMonthly = 0, adminFeeMonthly = 0,
  } = input;

  const i = monthlyRate / 100;
  const extras = (insuranceMonthly || 0) + (adminFeeMonthly || 0);
  const schedule: InstallmentRow[] = [];

  let balance = creditAmount;

  if (amortization === "PRICE") {
    const pmt = creditAmount * (i * Math.pow(1 + i, termMonths)) / (Math.pow(1 + i, termMonths) - 1);
    for (let n = 1; n <= termMonths; n++) {
      const interest = balance * i;
      const amort = pmt - interest;
      balance = Math.max(0, balance - amort);
      schedule.push({
        n,
        installment: round2(pmt + extras),
        interest: round2(interest),
        amortization: round2(amort),
        balance: round2(balance),
      });
    }
  } else {
    // SAC: amortização constante
    const amort = creditAmount / termMonths;
    for (let n = 1; n <= termMonths; n++) {
      const interest = balance * i;
      const installment = amort + interest;
      balance = Math.max(0, balance - amort);
      schedule.push({
        n,
        installment: round2(installment + extras),
        interest: round2(interest),
        amortization: round2(amort),
        balance: round2(balance),
      });
    }
  }

  const totalPaid = schedule.reduce((s, r) => s + r.installment, 0);
  const totalInterest = totalPaid - creditAmount - extras * termMonths;
  const annualRate = (Math.pow(1 + i, 12) - 1) * 100;

  // CET aproximado: TIR mensal das parcelas vs valor liberado
  const cetMonthly = irr(creditAmount, schedule.map((r) => r.installment));
  const cetAnnual = cetMonthly != null ? (Math.pow(1 + cetMonthly, 12) - 1) * 100 : annualRate;

  return {
    ltv: propertyValue > 0 ? round2((creditAmount / propertyValue) * 100) : 0,
    firstInstallment: schedule[0]?.installment ?? 0,
    lastInstallment: schedule[schedule.length - 1]?.installment ?? 0,
    totalPaid: round2(totalPaid),
    totalInterest: round2(totalInterest),
    annualRate: round2(annualRate),
    cetAnnual: round2(cetAnnual),
    schedule,
    amortization,
  };
}

// TIR mensal por bisseção (suficiente para CET de financiamento)
function irr(principal: number, cashflows: number[]): number | null {
  const npv = (rate: number) =>
    -principal + cashflows.reduce((s, cf, idx) => s + cf / Math.pow(1 + rate, idx + 1), 0);
  let lo = -0.99, hi = 1; // -99% a 100% a.m.
  if (npv(lo) * npv(hi) > 0) return null;
  for (let k = 0; k < 100; k++) {
    const mid = (lo + hi) / 2;
    const v = npv(mid);
    if (Math.abs(v) < 1e-4) return mid;
    if (npv(lo) * v < 0) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}
