// Sistema de amortização Price/SAC com carência, MIP, DFI e CET
// Replicado do projeto Typeform Builder (Ferreira Costa Capital)

export type CalcType = "price" | "sac";

export interface SimulationParams {
  calcType: CalcType;
  loanValue: number;
  emissionCostPct: number;
  rateMonth: number;
  months: number;
  gracePeriodMonths: number;
  seguroMipRate: number;
  seguroDfi: number;
  taxaAdm: number;
}

export interface AmortizationRow {
  n: number;
  amortization: number;
  interest: number;
  seguroMip: number;
  seguroDfi: number;
  taxaAdm: number;
  installment: number;
  balance: number;
}

export interface SimulationResult {
  params: SimulationParams;
  netValue: number;
  annualRate: string;
  /** Indicador histórico mantido para compatibilidade com simulações legadas. */
  cet: string;
  rows: AmortizationRow[];
}

export function runSimulation(p: SimulationParams): SimulationResult {
  const r = p.rateMonth / 100;
  const netValue = p.loanValue * (1 - p.emissionCostPct / 100);
  const annualRate = ((Math.pow(1 + r, 12) - 1) * 100).toFixed(2).replace(".", ",");

  const rows: AmortizationRow[] = [];
  const PV = p.loanValue;
  const mipRate = p.seguroMipRate / 100;
  const grace = p.gracePeriodMonths;
  const dfiPerMonth = (7.40 / 100000) * PV;

  rows.push({ n: 0, amortization: 0, interest: 0, seguroMip: 0, seguroDfi: 0, taxaAdm: 0, installment: 0, balance: PV });

  for (let i = 1; i <= grace; i++) {
    const bal = PV * Math.pow(1 + r, i);
    rows.push({ n: i, amortization: 0, interest: 0, seguroMip: 0, seguroDfi: 0, taxaAdm: 0, installment: 0, balance: bal });
  }

  const adjustedBalance = PV * Math.pow(1 + r, grace);
  const n = p.months - grace;
  if (n <= 0) return { params: p, netValue, annualRate, cet: "0,00", rows };

  const firstMip = (() => {
    let sum = 0;
    for (let m = 0; m <= grace; m++) sum += PV * Math.pow(1 + r, m) * mipRate;
    return sum;
  })();
  const firstDfi = dfiPerMonth * (grace + 1);

  let currentBalance = adjustedBalance;

  if (p.calcType === "price") {
    const factor = Math.pow(1 + r, n);
    const pmtBase = r > 0 ? adjustedBalance * (r * factor) / (factor - 1) : adjustedBalance / n;
    for (let k = 1; k <= n; k++) {
      const idx = grace + k;
      const interest = currentBalance * r;
      const amort = pmtBase - interest;
      const mip = k === 1 ? firstMip : currentBalance * mipRate;
      const dfi = k === 1 ? firstDfi : dfiPerMonth;
      const installment = pmtBase + mip + dfi + p.taxaAdm;
      currentBalance = k === n ? 0 : currentBalance - amort;
      rows.push({ n: idx, amortization: amort, interest, seguroMip: mip, seguroDfi: dfi, taxaAdm: p.taxaAdm, installment, balance: Math.max(0, currentBalance) });
    }
  } else {
    const A = adjustedBalance / n;
    for (let k = 1; k <= n; k++) {
      const idx = grace + k;
      const interest = currentBalance * r;
      const mip = k === 1 ? firstMip : currentBalance * mipRate;
      const dfi = k === 1 ? firstDfi : dfiPerMonth;
      const installment = A + interest + mip + dfi + p.taxaAdm;
      currentBalance = k === n ? 0 : currentBalance - A;
      rows.push({ n: idx, amortization: A, interest, seguroMip: mip, seguroDfi: dfi, taxaAdm: p.taxaAdm, installment, balance: Math.max(0, currentBalance) });
    }
  }

  const totalPaid = rows.reduce((sum, row) => sum + row.installment, 0);
  const cetMonthly = ((Math.pow(totalPaid / p.loanValue, 1 / p.months) - 1) * 100).toFixed(2).replace(".", ",");

  return { params: p, netValue, annualRate, cet: cetMonthly, rows };
}
