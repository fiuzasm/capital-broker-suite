import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
const bundle = await build({
  entryPoints: ["src/lib/bank-integration/shared-form.ts"],
  bundle: true,
  format: "esm",
  write: false,
});
const { leadProduct, destination, bankValue, visibleFields, sharedKey, sellerDocumentValues } =
  await import(
    "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
  );
test("produto cadastrado governa a operação para cada catálogo", () => {
  assert.equal(leadProduct("home_equity", "Auto Equity"), "AUTO_EQUITY");
  assert.equal(leadProduct(null, null), null);
  assert.equal(leadProduct(null, "Aquisição SFI"), "REAL_ESTATE_FINANCING");
  assert.equal(leadProduct("ACQUISITION_SFI", null), "REAL_ESTATE_FINANCING");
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

test("o vendedor e o anuente são condicionais sem interferir no cônjuge do comprador", () => {
  const owner = { key: "cashme_client_is_owner", options: ["Sim", "Não"] };
  const structure = {
    key: "cashme_ownership_structure",
    options: ["Único proprietário PF", "Múltiplos proprietários"],
  };
  const seller = { key: "cashme_seller_name", when: [owner.key, "Não"] };
  const married = {
    key: "cashme_seller_marital_status",
    options: ["Solteiro", "Casado"],
    when: [owner.key, "Não"],
  };
  const consent = {
    key: "cashme_seller_consent_required",
    options: ["Sim", "Não"],
    when: [married.key, "Casado"],
  };
  const spouse = { key: "cashme_seller_spouse_name", when: [consent.key, "Sim"] };
  const buyerSpouse = { key: "spouse_name" };
  const fields = [owner, structure, seller, married, consent, spouse, buyerSpouse];
  const values = {
    [owner.key]: "Não",
    [structure.key]: "Único proprietário PF",
    [married.key]: "Casado",
    [consent.key]: "Sim",
    [seller.key]: "Vendedor Sintético",
    [spouse.key]: "Anuente Sintético",
    spouse_name: "Cônjuge Comprador Sintético",
  };
  assert.deepEqual(visibleFields(fields, values), fields);
  assert.deepEqual(visibleFields(fields, { ...values, [owner.key]: "Sim" }), [
    owner,
    structure,
    buyerSpouse,
  ]);
  assert.deepEqual(visibleFields(fields, { ...values, [consent.key]: "Não" }), [
    owner,
    structure,
    seller,
    married,
    consent,
    buyerSpouse,
  ]);
  assert.notEqual(bankValue(spouse, values), bankValue(buyerSpouse, values));
});

const defaultsBundle = await build({
  entryPoints: ["src/lib/bank-integration/lead-defaults.ts"],
  bundle: true,
  format: "esm",
  write: false,
});
const { leadDefaults } = await import(
  "data:text/javascript;base64," +
    Buffer.from(defaultsBundle.outputFiles[0].text).toString("base64")
);
test("a titularidade informada na ficha é reaproveitada sem presumir a resposta", () => {
  assert.equal(
    leadDefaults({ operation_data: { property: { client_is_owner: false } } })
      .cashme_client_is_owner,
    "Não",
  );
  assert.equal(
    leadDefaults({ operation_data: { property: { client_is_owner: true } } })
      .cashme_client_is_owner,
    "Sim",
  );
  assert.equal(
    leadDefaults({ operation_data: { property: {} } }).cashme_client_is_owner,
    undefined,
  );
});

test("dados do documento de terceiro dependem de vínculo e CPF inequívocos", () => {
  const profile = {
    unknown: [
      { field: "cpf", value: "11144477735", document_id: "s", role: "unknown" },
      { field: "name", value: "Vendedor Sintético", document_id: "s", role: "unknown" },
    ],
  };
  const data = {
    cpf: "52998224725",
    cashme_seller_identity_doc: "s",
    cashme_seller_cpf: "111.444.777-35",
  };
  assert.deepEqual(sellerDocumentValues("cashme_seller_name", data, profile), [
    "Vendedor Sintético",
  ]);
  assert.deepEqual(sellerDocumentValues("cashme_seller_spouse_name", data, profile), []);
  assert.deepEqual(
    sellerDocumentValues(
      "cashme_seller_name",
      { ...data, cashme_seller_cpf: "12345678909" },
      profile,
    ),
    [],
  );
  assert.deepEqual(
    sellerDocumentValues("cashme_seller_name", { ...data, cpf: "11144477735" }, profile),
    [],
  );
});
