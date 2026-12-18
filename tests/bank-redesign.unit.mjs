import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

async function moduleFor(path) {
  const { outputFiles } = await build({
    entryPoints: [path],
    write: false,
    bundle: true,
    format: "esm",
  });
  return import(
    "data:text/javascript;base64," + Buffer.from(outputFiles[0].text).toString("base64")
  );
}

const { leadDefaults } = await moduleFor("src/lib/bank-integration/lead-defaults.ts");
const { fieldText, fieldIssue, inputDraft, fieldPayload } = await moduleFor(
  "src/lib/bank-integration/field-format.ts",
);

test("lead defaults keep residential city, purchase price and appraisal separate", () => {
  const values = leadDefaults({
    operation_type: "real_estate_financing",
    marital_status: "uniao_estavel",
    city: "Município do titular",
    property_value: 1700000,
    operation_data: {
      property: {
        city: "Município da garantia",
        number: "77 A",
        built_area: "120.50",
        private_area: "90",
      },
      financing: {
        asset_value: 1500000,
        purchase_price: 1400000,
        down_payment: 200000,
        term_months: 120,
      },
    },
  });
  assert.equal(values.residential_city, "Município do titular");
  assert.equal(values.property_city, "Município da garantia");
  assert.equal(values.property_value, "1700000");
  assert.equal(values.property_purchase_price, "1400000");
  assert.equal(values.marital_status, "União estável");
  assert.equal(values.no_number, "Não");
  assert.equal(values.property_number, "77 A");
  assert.equal(values.property_area, "120.50");
  assert.equal(values.term, "120");
});

test("an unconfirmed address never defaults to unnumbered", () => {
  assert.equal(leadDefaults({ property_number: " " }).no_number, undefined);
  assert.equal(leadDefaults({ property_number: "S/N" }).no_number, "Sim");
  assert.equal(leadDefaults({ property_number: "23" }).no_number, "Não");
  assert.equal(
    leadDefaults({ property_number: "23", operation_data: { property: { no_number: true } } })
      .no_number,
    undefined,
  );
  assert.equal(leadDefaults({ city: "Cidade residencial" }).property_city, undefined);
  assert.equal(
    leadDefaults({ operation_data: { property: { private_area: 85 } } }).property_area,
    undefined,
  );
});

test("formats identifiers, dates, money and area without inventing cleared values", () => {
  assert.equal(fieldText("cpf", "00000000000"), "000.000.000-00");
  assert.equal(fieldText("cnpj", "00000000000000"), "00.000.000/0000-00");
  assert.equal(fieldText("zip", "40285010"), "40285-010");
  assert.equal(fieldText("phone", "+55 (71) 99999-9999"), "(71) 99999-9999");
  assert.equal(fieldText("date", "1992-02-29"), "29/02/1992");
  assert.equal(fieldIssue("date", "29/02/1992"), null);
  assert.ok(fieldIssue("date", "29/02/1993"));
  assert.equal(fieldText("money", "1700000.25"), "R$ 1.700.000,25");
  assert.equal(fieldPayload("money", "R$ 1.700.000,25"), "1700000.25");
  assert.equal(inputDraft("money", "500."), "500,");
  assert.equal(inputDraft("money", ""), "");
  assert.equal(fieldText("money", ""), "");
  assert.equal(inputDraft("area", "120,50 m²"), "120,50");
  assert.equal(fieldPayload("area", "120,50"), "120.50");
  assert.equal(inputDraft("area", "-25"), null);
  assert.equal(inputDraft("area", "12xyz"), null);
  assert.ok(fieldIssue("area", "0"));
  assert.equal(inputDraft("integer", "12,3"), null);
});
