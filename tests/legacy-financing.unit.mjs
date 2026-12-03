import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateFinancingSimulation } from "../src/lib/legacy-acquisition/financing.js";

const inputs = {
  propertyValue: 500_000,
  downPayment: 100_000,
  termMonths: 360,
  annualEffectiveRatePercent: 11.5,
  incomeCommitmentPercent: 30,
  simulationId: "SIM-SYNTHETIC",
};

test("restored public SAC financing retains the first and last installments", () => {
  const result = calculateFinancingSimulation({ ...inputs, amortizationSystem: "sac" });
  assert.equal(result.financingAmount, 400_000);
  assert.equal(result.estimatedFirstPayment, 4756.1);
  assert.equal(result.estimatedLastPayment, 1121.24);
  assert.deepEqual(result.errors, []);
});

test("restored public Price financing retains the installment and rejects an invalid down payment", () => {
  const result = calculateFinancingSimulation({ ...inputs, amortizationSystem: "price" });
  assert.equal(result.estimatedPayment, 3789.65);
  assert.equal(result.estimatedLastPayment, null);
  const invalid = calculateFinancingSimulation({ ...inputs, downPayment: 600_000 });
  assert.equal(invalid.estimatedPayment, 0);
  assert.ok(invalid.errors.length > 0);
});
