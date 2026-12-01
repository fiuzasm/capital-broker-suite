import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  bodyBytes,
  parseEvent,
  paths,
  sign,
  verify,
} from "../supabase/functions/_shared/subscriber-contract.ts";

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../contracts/subscriber-v1/${name}.json`, import.meta.url)));

test("contrato comercial aceita fixtures e recusa dados alheios à finalidade", () => {
  const activation = fixture("activation");
  const policy = fixture("policy");
  assert.deepEqual(parseEvent(activation), activation);
  assert.deepEqual(parseEvent(policy), policy);
  assert.equal(parseEvent({ ...activation, payment: {} }), null);
  assert.equal(
    parseEvent({ ...activation, contact: { ...activation.contact, phone: "+550000000000" } }),
    null,
  );
  assert.equal(parseEvent({ ...policy, allowed_channels: ["email"], suppressed: true }), null);
  assert.equal(
    parseEvent({ ...activation, sharing: { ...activation.sharing, evidence_id: "absent" } }),
    null,
  );
});

test("assinatura vincula bytes, ambiente, rota, identificador e chave", async () => {
  const event = fixture("activation");
  const input = {
    path: paths.activation,
    environment: "local",
    kid: "synthetic",
    timestamp: "1800000000",
    eventId: event.event_id,
    bytes: bodyBytes(JSON.stringify(event)),
  };
  const key = crypto.randomUUID() + crypto.randomUUID();
  const signature = await sign(key, input);
  assert.equal(await verify(key, signature, input), true);
  assert.equal(await verify(key, signature, { ...input, path: paths.policy }), false);
  assert.equal(await verify(key, signature, { ...input, environment: "staging" }), false);
  assert.equal(
    await verify(key, signature, { ...input, bytes: bodyBytes(JSON.stringify(event, null, 2)) }),
    false,
  );
  assert.equal(await verify(crypto.randomUUID(), signature, input), false);
});
