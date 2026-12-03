import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateAutoEquityPaidPercent,
  calculateAutoEquityPotential,
  calculateAutoEquityScenarios,
  getAutoEquityBaseModelName,
  isAutoEquityYearEligible,
  normalizeAutoEquityBrandName,
} from "../src/lib/legacy-credit/auto-equity.js";
import {
  calculateVehicleFinancing,
  calculateVehicleFinancingScenarios,
  VEHICLE_FINANCING_DEFAULT_CONFIG,
} from "../src/lib/legacy-credit/vehicle-financing.js";
import { runProductSimulation } from "../src/lib/legacy-credit/amortization.ts";
import { productForOperation } from "../src/lib/legacy-credit/lead-product.ts";

test("Auto Equity keeps the deployed FIPE limit, year ranges and qualification policy", () => {
  assert.equal(calculateAutoEquityPotential(80_000), 72_000);
  assert.equal(calculateAutoEquityPaidPercent(50_000, 40_000), 20);
  assert.equal(calculateAutoEquityPaidPercent(50_000, 60_000), 0);
  assert.equal(isAutoEquityYearEligible(2009, {}, 2026), true);
  assert.equal(isAutoEquityYearEligible(2019, { isArmored: true }, 2026), false);
  assert.equal(isAutoEquityYearEligible(2021, { isPcd: true }, 2026), true);
  assert.equal(normalizeAutoEquityBrandName("VW - VolksWagen"), "Volkswagen");
  assert.equal(normalizeAutoEquityBrandName("constructor"), null);
  assert.equal(getAutoEquityBaseModelName("Grand Cherokee 3.0"), "Grand Cherokee");
  assert.deepEqual(
    calculateAutoEquityScenarios({ requestedAmount: 45_000, vehicleValue: 80_000 }),
    [],
  );
});

test("vehicle financing uses the deployed Price reference and subtracts the down payment", () => {
  const config = VEHICLE_FINANCING_DEFAULT_CONFIG;
  assert.equal(config.annualInterestRate, 11.9);
  assert.deepEqual(config.availableTerms, [12, 24, 36, 48, 60]);
  const input = {
    purchasePrice: 80_000,
    fipeDetail: { priceValue: 80_000 },
    downPayment: 20_000,
    annualInterestRate: config.annualInterestRate,
    monthlyInterestRate: config.monthlyInterestRate,
    termMonths: 48,
  };
  const result = calculateVehicleFinancing(input);
  assert.equal(result.financedAmount, 60_000);
  assert.equal(result.financedPercentage, 75);
  assert.equal(result.installmentAmount.toFixed(2), "1559.38");
  assert.ok(calculateVehicleFinancingScenarios(input, config.availableTerms).length === 5);
});

test("the recovered CET discounts the original installment cash flows", () => {
  const result = runProductSimulation({
    calcType: "price",
    loanValue: 100_000,
    emissionCostPct: 0,
    rateMonth: 1,
    months: 12,
    gracePeriodMonths: 0,
    seguroMipRate: 0,
    seguroDfi: 0,
    taxaAdm: 0,
  });
  assert.equal(result.cet, "1,01");
  assert.equal(result.rows.at(-1).balance, 0);
  assert.equal(productForOperation("auto_equity"), "auto_equity");
  assert.equal(productForOperation("cgi"), "home_equity");
});
