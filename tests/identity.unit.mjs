import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { claimsOf, configuredOrigin, readSmallBody } from "../src/lib/identity/contract.ts";

test("identity uses exact HTTPS origins and test-only loopback", () => {
  assert.equal(
    configuredOrigin("https://platform.example.test", false),
    "https://platform.example.test",
  );
  for (const origin of [
    "https://platform.example.test/",
    "https://platform.example.test/?external=true",
    "https://operator@platform.example.test",
    "http://127.0.0.1:65431",
  ])
    assert.equal(configuredOrigin(origin, false), null);
  assert.equal(configuredOrigin("http://127.0.0.1:65431", true), "http://127.0.0.1:65431");
});

test("privileged roles and malformed claims are rejected", () => {
  const id = "10000000-0000-4000-8000-000000000001";
  const valid = {
    sub: id,
    org: id,
    sid: id,
    revision: "1",
    role: "broker",
    authenticated_at: 1,
    name: "Pessoa",
    organization: "Imobiliária",
  };
  assert.deepEqual(claimsOf(valid), valid);
  for (const role of ["admin", "gerente", "assistant", "superadmin"]) {
    assert.throws(() => claimsOf({ ...valid, role }), /invalid_claims/);
  }
  assert.throws(() => claimsOf({ ...valid, revision: 1 }), /invalid_field/);
  assert.throws(() => claimsOf({ ...valid, organization: "Name\nHidden" }), /invalid_field/);
});

test("portal labels use the full brand and the ingress body is bounded", async () => {
  const view = readFileSync(
    new URL("../src/lib/identity/view.server.tsx", import.meta.url),
    "utf8",
  );
  assert.match(view, /Área integrada \| Ferreira Costa Capital/);
  assert.match(view, /Voltar à FCC Imob/);
  const request = new Request("https://platform.example.test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "0123456789",
  });
  await assert.rejects(readSmallBody(request, "application/json", 9), /body_too_large/);
});

test("install metadata keeps the full name and printable PNG sizes", () => {
  const assets = new URL("../public", import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL(assets + "/manifest.webmanifest"), "utf8"));
  assert.equal(manifest.short_name, "Ferreira Costa Capital");
  const social = readFileSync(new URL(assets + "/images/ferreira-costa-capital-social.png"));
  assert.equal(social.readUInt32BE(16), 1200);
  assert.equal(social.readUInt32BE(20), 630);
  for (const icon of manifest.icons) {
    assert.equal(icon.type, "image/png");
    const bytes = readFileSync(new URL(assets + icon.src));
    assert.equal(bytes.subarray(1, 4).toString("ascii"), "PNG");
    assert.equal(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`, icon.sizes);
  }
});
