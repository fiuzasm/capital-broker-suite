import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";

const base = "http://127.0.0.1:65421";
const mailpit = "http://127.0.0.1:65424";
const key = process.env.CAPITAL_TEST_ANON_KEY;
assert.ok(key, "Inicie o Supabase descartável pelo script de teste");
const password = "Local-only-Phase-1-passphrase!";
const account = (suffix) => `11111111-0000-4000-8000-${String(suffix).padStart(12, "0")}`;
const broker = (suffix) => `22222222-0000-4000-8000-${String(suffix).padStart(12, "0")}`;
const lead = (suffix) => `33333333-0000-4000-8000-${String(suffix).padStart(12, "0")}`;

function client() {
  return createClient(base, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function success(result) {
  assert.equal(
    result.error,
    null,
    `Falha na operação: ${result.error?.code ?? result.error?.name ?? ""}`,
  );
  return result.data;
}

async function signedIn(label, secret = password) {
  const api = client();
  success(await api.auth.signInWithPassword({ email: `${label}@example.test`, password: secret }));
  return api;
}

async function edge(api, name, body, authorization) {
  const token = (await api.auth.getSession()).data.session?.access_token;
  return fetch(`${base}/functions/v1/${name}`, {
    method: "POST",
    headers: {
      apikey: key,
      "content-type": "application/json",
      ...(authorization || token ? { authorization: authorization ?? `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function expectStatus(response, expected) {
  assert.equal(response.status, expected, `Resposta HTTP inesperada (${response.status})`);
}

async function mailLink(recipient, type) {
  for (let attempt = 0; attempt < 25; attempt++) {
    const listing = await (await fetch(`${mailpit}/api/v1/messages`)).json();
    for (const message of listing.messages ?? []) {
      if (!message.To.some((entry) => entry.Address === recipient)) continue;
      const full = await (await fetch(`${mailpit}/api/v1/message/${message.ID}`)).json();
      const match = full.HTML.match(/href="([^"]+)"/);
      if (!match) continue;
      const url = new URL(match[1].replaceAll("&amp;", "&"));
      assert.ok(["127.0.0.1", "localhost"].includes(url.hostname));
      assert.equal(url.port, "65421");
      if (url.searchParams.get("type") === type) return url;
    }
    await wait(200);
  }
  assert.fail(`Mensagem sintética não encontrada para o fluxo ${type}`);
}

async function verifyMail(recipient, type) {
  const response = await fetch(await mailLink(recipient, type), { redirect: "manual" });
  assert.equal(response.status, 303);
  const location = new URL(response.headers.get("location"));
  return new URLSearchParams(location.hash.slice(1));
}

function totp(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.replace(/=+$/, "")]
    .map((char) => alphabet.indexOf(char).toString(2).padStart(5, "0"))
    .join("");
  const keyBytes = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", keyBytes).update(counter).digest();
  return String((digest.readUInt32BE(digest.at(-1) & 15) & 0x7fffffff) % 1_000_000).padStart(
    6,
    "0",
  );
}

test("Supabase local — autorização e fluxos existentes", { timeout: 160_000 }, async (t) => {
  const anon = client();
  const [admin, manager, ownerA, ownerB, member, pending, rejected, inactive, memberB] =
    await Promise.all(
      [
        "admin",
        "manager",
        "owner-a",
        "owner-b",
        "member-a",
        "pending",
        "rejected",
        "inactive",
        "member-b",
      ].map((name) => signedIn(name)),
    );

  await t.test("nega visitante, pendente, rejeitado e corretor inativo", async () => {
    const anonLeads = await anon.from("leads").select("id");
    assert.ok(anonLeads.error || anonLeads.data.length === 0);
    assert.ok((await anon.rpc("is_user_approved", { _user_id: account(1) })).error);
    for (const api of [pending, rejected, inactive]) {
      assert.deepEqual(success(await api.from("leads").select("id")), []);
      assert.equal(success(await api.rpc("is_operational_user")), false);
      assert.deepEqual(success(await api.from("banks").select("id")), []);
    }
    assert.equal(
      success(
        await pending.from("profiles").select("approval_status").eq("id", account(6)).single(),
      ).approval_status,
      "pending",
    );
  });

  await t.test("separa equipes, dono, membro removido e equipe interna", async () => {
    for (const api of [ownerA, member]) {
      assert.deepEqual(success(await api.from("leads").select("id")), [{ id: lead(1) }]);
    }
    for (const api of [ownerB, memberB]) {
      assert.deepEqual(success(await api.from("leads").select("id")), [{ id: lead(2) }]);
    }
    for (const api of [admin, manager]) {
      assert.equal(success(await api.from("leads").select("id")).length, 3);
    }
    assert.equal(
      success(
        await member.rpc("can_access_lead_file", { _user_id: account(1), _lead_id: lead(2) }),
      ),
      false,
    );
  });

  await t.test(
    "restringe campos de aprovação, alteração de papéis e escrita de vínculos",
    async () => {
      const allowed = await ownerA
        .from("profiles")
        .update({ phone: "0000" })
        .eq("id", account(3))
        .select("phone")
        .single();
      assert.equal(success(allowed).phone, "0000");
      assert.ok(
        (await ownerA.from("profiles").update({ approved_at: null }).eq("id", account(3))).error,
      );
      assert.ok(
        (
          await pending
            .from("profiles")
            .update({ approval_status: "approved" })
            .eq("id", account(6))
        ).error,
      );
      assert.ok(
        (await ownerA.from("user_roles").update({ role: "admin" }).eq("user_id", account(3))).error,
      );
      assert.ok(
        (
          await ownerA
            .from("broker_members")
            .update({ status: "removed" })
            .eq("member_user_id", account(5))
        ).error,
      );
      assert.ok(
        (
          await manager
            .from("brokers")
            .update({ user_id: account(2) })
            .eq("id", broker(3))
        ).error,
      );
      assert.ok((await manager.rpc("admin_approve_user", { _target_user_id: account(6) })).error);
      assert.ok(
        (
          await ownerA.rpc("set_broker_team_member", {
            _actor_id: account(3),
            _broker_id: broker(3),
            _member_id: account(6),
            _active: true,
          })
        ).error,
      );
    },
  );

  await t.test("preserva gestão de corretores, comissões e o funil Home Equity", async () => {
    const newBroker = success(
      await manager
        .from("brokers")
        .insert({ full_name: "Corretor sintético", email: "new-broker@example.test" })
        .select("id")
        .single(),
    );
    success(
      await manager.from("brokers").update({ city: "Cidade sintética" }).eq("id", newBroker.id),
    );
    success(await manager.from("brokers").delete().eq("id", newBroker.id));
    const created = success(
      await ownerA
        .from("leads")
        .insert({
          client_name: "Lead sintético",
          broker_id: broker(3),
          operation_type: "cgi",
        })
        .select("id,status")
        .single(),
    );
    assert.equal(created.status, "novo_lead");
    assert.ok(
      (await ownerA.from("leads").insert({ client_name: "Fixture", broker_id: broker(4) })).error,
    );
    assert.ok(
      (await ownerA.from("leads").update({ status: "aprovado" }).eq("id", created.id)).error,
    );
    assert.equal(
      success(
        await manager
          .from("leads")
          .update({ status: "em_contato" })
          .eq("id", created.id)
          .select("status")
          .single(),
      ).status,
      "em_contato",
    );
    assert.deepEqual(success(await member.rpc("list_lead_assignment_brokers")), [
      { id: broker(3), full_name: "Equipe sintética A", is_owned: false },
    ]);
    assert.ok(
      (
        await ownerA
          .from("leads")
          .update({ broker_id: broker(4) })
          .eq("id", created.id)
      ).error,
    );
    assert.equal(success(await ownerA.from("commissions").select("amount").single()).amount, 600);
    assert.deepEqual(success(await member.from("commissions").select("amount")), []);
    assert.equal(success(await manager.from("commissions").select("amount").single()).amount, 600);
  });

  await t.test("autentica e autoriza as três Edge Functions", async () => {
    for (const [name, body] of [
      ["admin-users", { action: "list" }],
      ["broker-team", { action: "list" }],
      ["commercial-defense", { lead_id: lead(1) }],
    ]) {
      await expectStatus(await edge(anon, name, body, "Bearer invalid"), 401);
      await expectStatus(await edge(pending, name, body), 403);
    }
    await expectStatus(await edge(manager, "admin-users", { action: "list" }), 403);
    await expectStatus(await edge(member, "broker-team", { action: "list" }), 403);
    await expectStatus(await edge(inactive, "broker-team", { action: "list" }), 403);
    await expectStatus(await edge(ownerB, "commercial-defense", { lead_id: lead(1) }), 404);
    await expectStatus(
      await edge(ownerA, "commercial-defense", { lead_id: lead(1), lead: {} }),
      400,
    );
    // O recurso passa pela autorização. O gateway de IA fica desligado.
    await expectStatus(await edge(ownerA, "commercial-defense", { lead_id: lead(1) }), 503);
    await expectStatus(await edge(ownerA, "broker-team", { action: "list" }), 200);
    await expectStatus(await edge(admin, "admin-users", { action: "list" }), 200);
  });

  await t.test("protege arquivos e versões e impede novos links assinados", async () => {
    const bucket = (api) => api.storage.from("lead-documents");
    const body = new Blob(["arquivo sintético"], { type: "text/plain" });
    const path = `${lead(1)}/synthetic.txt`;
    success(await bucket(ownerA).upload(path, body, { cacheControl: "0" }));
    assert.ok((await bucket(ownerA).upload("invalid/demo.txt", body)).error);
    assert.equal(await success(await bucket(member).download(path)).text(), "arquivo sintético");
    assert.ok((await bucket(ownerB).download(path)).error);
    assert.ok((await bucket(anon).download(path)).error);
    assert.ok((await bucket(ownerA).createSignedUrl(path, 60)).error);
    const batch = await bucket(ownerA).createSignedUrls([path], 60);
    assert.ok(batch.error || !batch.data?.some((item) => item.signedUrl));
    assert.ok((await bucket(ownerA).createSignedUploadUrl(`${lead(1)}/blocked.txt`)).error);
    const versionArgs = {
      _lead_id: lead(1),
      _doc_name: "Sintético",
      _file_path: path,
      _original_filename: "synthetic.txt",
      _size_bytes: body.size,
    };
    const id = success(await ownerA.rpc("register_lead_document_version", versionArgs));
    assert.equal(success(await ownerA.rpc("register_lead_document_version", versionArgs)), id);
    assert.ok(
      (
        await ownerA.rpc("register_lead_document_version", {
          ...versionArgs,
          _file_path: `${lead(1)}/missing.txt`,
        })
      ).error,
    );
    assert.ok(
      (await manager.rpc("register_lead_document_version", { ...versionArgs, _lead_id: lead(2) }))
        .error,
    );
    assert.equal(
      success(await member.from("document_versions").select("is_current").eq("id", id).single())
        .is_current,
      true,
    );
    assert.deepEqual(success(await ownerB.from("document_versions").select("id").eq("id", id)), []);
  });

  await t.test("revoga equipe individualmente em PostgREST e Storage", async () => {
    await expectStatus(
      await edge(ownerB, "broker-team", { action: "invite", email: "member-a@example.test" }),
      200,
    );
    assert.equal(success(await member.from("leads").select("id").eq("id", lead(2))).length, 1);
    await expectStatus(
      await edge(ownerA, "broker-team", { action: "remove", member_user_id: account(5) }),
      200,
    );
    assert.equal(success(await member.rpc("is_operational_user")), true);
    assert.deepEqual(success(await member.from("leads").select("id")), [{ id: lead(2) }]);
    assert.ok(
      (await member.storage.from("lead-documents").download(`${lead(1)}/synthetic.txt`)).error,
    );
    assert.deepEqual(success(await member.from("document_versions").select("id")), []);
  });

  await t.test("Realtime e notificações só entregam eventos do escopo atual", async () => {
    const received = [];
    const { session } = success(await member.auth.getSession());
    await member.realtime.setAuth(session.access_token);
    const channel = member.channel("phase1-notifications").on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "notifications",
        filter: `user_id=eq.${account(5)}`,
      },
      (payload) => received.push(payload.new.lead_id),
    );
    const postgresReady = new Promise((resolve, reject) => {
      channel.on("system", {}, (payload) => {
        if (payload.status === "ok" && payload.message === "Subscribed to PostgreSQL") resolve();
      });
      channel.subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(new Error(status));
      });
    });
    await Promise.race([
      postgresReady,
      wait(10_000, undefined, { ref: false }).then(() =>
        assert.fail("Realtime não assinou o PostgreSQL"),
      ),
    ]);
    try {
      for (const id of [lead(1), lead(2)]) {
        success(
          await manager.from("tasks").insert({
            lead_id: id,
            title: "Tarefa sintética",
            assigned_to: account(5),
            created_by: account(2),
          }),
        );
      }
      for (let attempt = 0; attempt < 40 && !received.includes(lead(2)); attempt++) await wait(100);
      const notifications = success(await member.from("notifications").select("lead_id"));
      assert.ok(notifications.some((row) => row.lead_id === lead(2)));
      assert.ok(notifications.every((row) => row.lead_id !== lead(1)));
      assert.deepEqual(received, [lead(2)]);
    } finally {
      await member.removeChannel(channel);
      member.realtime.disconnect();
    }
  });

  await t.test("primeiro acesso de funcionário e aprovação preservam o vínculo", async () => {
    const email = "new-team-member@example.test";
    await expectStatus(
      await edge(ownerA, "broker-team", { action: "invite", email, full_name: "Membro sintético" }),
      200,
    );
    const invited = client();
    success(
      await invited.auth.resetPasswordForEmail(email, {
        redirectTo: "http://127.0.0.1:3100/reset-password",
      }),
    );
    const recovery = await verifyMail(email, "recovery");
    const { user } = success(
      await invited.auth.setSession({
        access_token: recovery.get("access_token"),
        refresh_token: recovery.get("refresh_token"),
      }),
    );
    success(await invited.auth.updateUser({ password }));
    assert.equal(success(await invited.rpc("is_operational_user")), false);
    await expectStatus(
      await edge(admin, "admin-users", { action: "approve_user", user_id: user.id }),
      200,
    );
    assert.equal(success(await invited.rpc("is_operational_user")), true);
    assert.deepEqual(success(await invited.from("brokers").select("id")), []);
    assert.deepEqual(success(await invited.from("leads").select("id").eq("id", lead(2))), []);
  });

  await t.test("inscrição, confirmação, aprovação e recuperação de senha", async () => {
    const api = client();
    const email = "signup-qa@example.test";
    const signup = success(await api.auth.signUp({ email, password }));
    assert.equal(signup.session, null);
    const confirmation = await verifyMail(email, "signup");
    assert.ok(confirmation.get("access_token"));
    const registered = await signedIn("signup-qa");
    assert.equal(success(await registered.rpc("is_operational_user")), false);
    await expectStatus(
      await edge(admin, "admin-users", { action: "approve_user", user_id: signup.user.id }),
      200,
    );
    assert.equal(success(await registered.rpc("is_operational_user")), true);

    success(
      await api.auth.resetPasswordForEmail(email, {
        redirectTo: "http://127.0.0.1:3100/reset-password",
      }),
    );
    const recovery = await verifyMail(email, "recovery");
    const nextPassword = "Local-only-Phase-1-new-passphrase!";
    success(
      await api.auth.setSession({
        access_token: recovery.get("access_token"),
        refresh_token: recovery.get("refresh_token"),
      }),
    );
    success(await api.auth.updateUser({ password: nextPassword }));
    assert.ok((await client().auth.signInWithPassword({ email, password })).error);
    const recovered = await signedIn("signup-qa", nextPassword);
    success(await recovered.auth.refreshSession());
    success(await recovered.auth.signOut());
  });

  await t.test(
    "Sessão administrativa normal permite gestão e mantém a trilha mesmo com fator cadastrado",
    async () => {
      const enrolled = success(
        await admin.auth.mfa.enroll({ factorType: "totp", friendlyName: "Fixture" }),
      );
      const phase = Date.now() % 30_000;
      if (phase > 27_000) await wait(30_100 - phase);
      success(
        await admin.auth.mfa.challengeAndVerify({
          factorId: enrolled.id,
          code: totp(enrolled.totp.secret),
        }),
      );
      const aal1 = await signedIn("admin");
      assert.equal(success(await aal1.rpc("admin_can_manage_users")), true);
      assert.equal(success(await aal1.rpc("bank_integration_admin")), true);
      assert.equal(success(await aal1.rpc("legacy_contract_admin")), true);
      assert.equal(success(await manager.rpc("bank_integration_admin")), false);
      assert.equal(success(await ownerA.rpc("admin_can_manage_users")), false);
      await expectStatus(
        await edge(ownerA, "admin-users", {
          action: "set_role",
          user_id: account(6),
          role: "gerente",
        }),
        403,
      );

      assert.equal(success(await admin.rpc("admin_can_manage_users")), true);
      await expectStatus(
        await edge(aal1, "admin-users", {
          action: "set_role",
          user_id: account(6),
          role: "gerente",
        }),
        200,
      );
      assert.deepEqual(
        success(await admin.from("user_roles").select("role").eq("user_id", account(6))),
        [{ role: "gerente" }],
      );
      const audit = success(
        await admin
          .from("access_logs")
          .select("user_id,event_type")
          .eq("target_user_id", account(6))
          .eq("event_type", "role_changed"),
      );
      assert.equal(audit.filter((row) => row.user_id === account(1)).length, 2);
      assert.ok((await admin.rpc("admin_delete_user", { _target_user_id: account(1) })).error);
      await expectStatus(
        await edge(admin, "admin-users", { action: "delete_user", user_id: account(6) }),
        200,
      );
      assert.equal(success(await pending.rpc("is_operational_user")), false);
    },
  );
});
