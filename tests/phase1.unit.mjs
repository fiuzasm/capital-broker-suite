import assert from "node:assert/strict";
import test from "node:test";
import { requestCommercialDefense } from "../supabase/functions/commercial-defense/gateway.ts";
import { commercialDefenseContext } from "../supabase/functions/commercial-defense/context.ts";

test("a defesa comercial usa categorias e faixa de LTV sem identificadores ou valores exatos", () => {
  const input = {
    client_type: "PF",
    property_paid_off: true,
    property_value: 100_000,
    desired_credit: 40_000,
    client_name: "Nome sintético",
    email: "example@example.test",
    monthly_income: 999,
  };
  assert.deepEqual(commercialDefenseContext(input), {
    tipo_de_cliente: "PF",
    garantia_quitada: true,
    faixa_ltv: "40% a menos de 50%",
  });
});

test("a defesa comercial mantém desconhecido e limita o detalhe para LTV elevado", () => {
  const input = { client_type: "PJ", desired_credit: 100, property_paid_off: null };
  assert.equal(commercialDefenseContext({ ...input, property_value: null }).faixa_ltv, null);
  assert.equal(
    commercialDefenseContext({ ...input, property_value: 50 }).faixa_ltv,
    "100% ou mais",
  );
});

test("a defesa autorizada pode receber um rascunho de provedor simulado sem conexão externa", async () => {
  const lead = {
    client_type: "PJ",
    property_paid_off: true,
    property_value: 100,
    desired_credit: 50,
  };
  const response = await requestCommercialDefense(lead, "synthetic", async (url, options) => {
    assert.equal(url, "https://ai.gateway.lovable.dev/v1/chat/completions");
    const body = JSON.parse(options.body);
    assert.deepEqual(JSON.parse(body.messages[1].content), commercialDefenseContext(lead));
    return Response.json({ choices: [{ message: { content: "Rascunho sintético" } }] });
  });
  assert.equal((await response.json()).choices[0].message.content, "Rascunho sintético");
});
