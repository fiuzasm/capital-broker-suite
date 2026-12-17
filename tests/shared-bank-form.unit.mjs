import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
const bundle = await build({
  entryPoints: ["src/lib/bank-integration/shared-form.ts"],
  bundle: true,
  format: "esm",
  write: false,
});
const { leadProduct, destination, bankValue, visibleFields, sharedKey } = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);
test("produto cadastrado governa a operação para cada catálogo", () => {
  assert.equal(leadProduct("home_equity", "Auto Equity"), "AUTO_EQUITY");
  assert.equal(leadProduct(null, null), null);
  assert.equal(leadProduct("home_equity", "Produto sem correspondência"), null);
  assert.equal(destination("AUTO_EQUITY", "cashme", ["HOME_EQUITY"]), null);
  assert.equal(destination("AUTO_EQUITY", "creditas", ["AUTO_EQUITY"]), "AUTO_EQUITY");
  assert.equal(
    destination("REAL_ESTATE_FINANCING", "galleria", ["GALLERIA_FINANCING_50_LTV"]),
    "GALLERIA_FINANCING_50_LTV",
  );
});
test("uma edição do CPF e estado civil atende três bancos e revela os campos condicionais", () => {
  const values = { cpf: "00000000000", marital_status: "Casado" };
  for (const prefix of ["creditas", "cashme", "galleria"]) {
    const field = { key: prefix + "_cpf", form: { key: "cpf", options: {} } };
    const raw = prefix === "galleria" ? "Casado(a)" : "Casado";
    const civil = {
      key: prefix + "_civil",
      options: [raw],
      form: { key: "marital_status", options: { [raw]: "Casado" } },
    };
    const spouse = { key: prefix + "_spouse", when: [civil.key, raw] };
    assert.equal(sharedKey(field, values), "cpf");
    assert.equal(bankValue(field, values), values.cpf);
    assert.equal(bankValue(civil, values), raw);
    assert.deepEqual(visibleFields([field, civil, spouse], values), [field, civil, spouse]);
    assert.deepEqual(
      visibleFields([field, civil, spouse], { ...values, marital_status: "Solteiro" }),
      [field, civil],
    );
    assert.equal(bankValue(field, { ...values, cpf: "11111111111" }), "11111111111");
  }
});
