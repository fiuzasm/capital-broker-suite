import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { readFinanceBody } from "@/lib/credit-integration/protocol";
import { bank, proposalId, type BankOperation } from "./contract";
import { bankFailure, bankResponse, checked, db } from "./data.server";
import { BankError, engine, hash, historyPage } from "./engine.server";
import { syncVersion } from "./documents.server";

const envelope = z.object({
  event_id: z.string().uuid(),
  event_type: z.string().max(80),
  platform: z.string().max(32),
  occurred_at: z.iso.datetime({ offset: true }),
  data: z.record(z.string(), z.unknown()),
});
const bankChange = z.object({ proposal_id: proposalId, revision: z.number().int().positive() });
const updates = new Set([
  "proposal.created",
  "proposal.updated",
  "proposal.status_changed",
  "proposal.stage_changed",
  "proposal.amount_changed",
]);

export function observation(item: z.infer<typeof import("./contract").history>["items"][number]) {
  const current = item.current;
  return {
    revision: item.revision,
    moved: current.dates.updated_at,
    detected: item.occurred_at,
    data: {
      ...current.status,
      credit: current.credit,
      protocol: current.source.protocol,
      proposal_url: current.source.proposal_url,
      operation_type: current.operation_type,
      bank_created_at: current.dates.created_at,
    },
  };
}

export async function readObservations(
  institution: BankOperation["institution"],
  id: string,
  after: number,
) {
  const first = await historyPage(institution, id);
  if (!first.items.length) throw new BankError(503, "Histórico bancário indisponível.");
  const revisions = new Map(first.items.map((entry) => [entry.revision, entry]));
  let items = first.items;
  for (
    let page = 2;
    (page - 1) * 50 < first.total && items.every((entry) => entry.revision > after);
    page++
  ) {
    ({ items } = await historyPage(institution, id, page));
    if (!items.length) break;
    for (const entry of items) revisions.set(entry.revision, entry);
  }
  const updates = [...revisions.values()]
    .filter((entry) => entry.revision > after)
    .sort((a, b) => a.revision - b.revision);
  if (
    updates.some(
      (entry, index) =>
        entry.revision !== after + index + 1 ||
        entry.current.platform !== institution ||
        entry.current.proposal_id !== id,
    )
  )
    throw new BankError(503, "Histórico inconsistente. Atualize a consulta e tente novamente.");
  return updates;
}

export async function reconcile(op: BankOperation, source: string, eventId: string | null = null) {
  if (!op.proposal_id) return;
  const id = op.proposal_id;
  const updates = await readObservations(op.institution, id, op.revision);
  for (const item of updates) {
    const entry = observation(item);
    checked(
      await db.rpc("bank_project_observation", {
        p_operation: op.id,
        p_proposal: id,
        p_revision: item.revision,
        p_source: source,
        p_event: eventId,
        p_data: entry.data,
        p_moved: entry.moved,
        p_detected: entry.detected,
      }),
    );
  }
}

export async function bankWebhook(request: Request) {
  const secret = process.env.FCC_BANK_WEBHOOK_SECRET;
  if (!secret || secret.length < 32 || secret === process.env.FCC_BANK_ENGINE_KEY)
    return bankResponse({ error: "Receptor indisponível." }, 503);
  const stamp = request.headers.get("x-fcc-timestamp") ?? "";
  const signature = request.headers.get("x-fcc-signature") ?? "";
  if (
    !/^\d{10}$/.test(stamp) ||
    Math.abs(Date.now() / 1000 - Number(stamp)) > 300 ||
    !/^sha256=[a-f0-9]{64}$/.test(signature)
  )
    return bankResponse({ error: "Assinatura inválida." }, 401);
  try {
    const body = await readFinanceBody(request, 65536);
    if (!body) return bankResponse({ error: "Evento excede o limite." }, 413);
    const digest = createHmac("sha256", secret)
      .update(stamp + ".")
      .update(body)
      .digest();
    if (!timingSafeEqual(digest, Buffer.from(signature.slice(7), "hex")))
      return bankResponse({ error: "Assinatura inválida." }, 401);
    let raw: unknown;
    try {
      raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
    } catch {
      return bankResponse({ error: "Evento inválido." }, 400);
    }
    const parsed = envelope.safeParse(raw);
    if (!parsed.success || parsed.data.event_id !== request.headers.get("x-fcc-event-id"))
      return bankResponse({ error: "Evento inválido." }, 400);
    const event = parsed.data;
    if (!updates.has(event.event_type)) return bankResponse({ accepted: true });
    const change = bankChange.safeParse(event.data);
    const institution = bank.safeParse(event.platform);
    if (!change.success || !institution.success)
      return bankResponse({ error: "Evento inválido." }, 400);
    const bodyHash = hash(body);
    checked(
      await db.from("bank_inbox").upsert(
        {
          event_id: event.event_id,
          event_hash: bodyHash,
          institution: institution.data,
          proposal_id: change.data.proposal_id,
          revision: change.data.revision,
          occurred_at: event.occurred_at,
        },
        { onConflict: "event_id", ignoreDuplicates: true },
      ),
    );
    const saved = checked(
      await db.from("bank_inbox").select("event_hash").eq("event_id", event.event_id).single(),
    );
    if (!saved || saved.event_hash !== bodyHash)
      return bankResponse({ error: "Evento conflitante." }, 409);
    const op = checked(
      await db
        .from("bank_operations")
        .select("*")
        .eq("institution", institution.data)
        .eq("proposal_id", change.data.proposal_id)
        .maybeSingle(),
    ) as BankOperation | null;
    if (op && op.revision < change.data.revision) await reconcile(op, "webhook", event.event_id);
    return bankResponse({ accepted: true });
  } catch (error) {
    return bankFailure(error);
  }
}

export async function bankReconciliation(request: Request) {
  const secret = process.env.CRON_SECRET;
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + secret);
  if (
    !secret ||
    secret.length < 32 ||
    expected.length !== actual.length ||
    !timingSafeEqual(expected, actual)
  )
    return bankResponse({ error: "Não autorizado." }, 401);
  try {
    if (new URL(request.url).search === "?check=health") {
      const [health, institutions] = await Promise.all([
        engine("/health", z.object({ status: z.literal("ok") })),
        engine("/financial-platforms", z.array(z.object({ id: bank }))),
      ]);
      if (new Set(institutions.map((entry) => entry.id)).size !== 3)
        throw new BankError(502, "Catálogo do motor bancário incompleto.");
      return bankResponse({
        status: health.status,
        institutions: institutions.map((entry) => entry.id),
      });
    }
    const operations = checked(
      await db
        .from("bank_operations")
        .select("*")
        .not("proposal_id", "is", null)
        .order("checked_at", { ascending: true, nullsFirst: true })
        .order("id")
        .limit(8),
    ) as BankOperation[];
    const queued = checked(await db.rpc("bank_pending_documents", { p_limit: 4 })) as {
      lead_id: string;
      version_id: string;
      engine_client_id: string;
    }[];
    const outcome = await Promise.allSettled([
      engine("/sync/all", z.array(z.object({ job_id: z.string().uuid(), platform: bank })), {
        json: {},
      }),
      ...operations.map(async (op) => {
        try {
          await reconcile(op, "reconciliation");
        } finally {
          checked(
            await db
              .from("bank_operations")
              .update({ checked_at: new Date().toISOString() })
              .eq("id", op.id)
              .eq("proposal_id", op.proposal_id),
          );
        }
      }),
      ...queued.map((item) => syncVersion(item.lead_id, item.engine_client_id, item.version_id)),
    ]);
    const failures = outcome.filter((result) => result.status === "rejected").length;
    if (failures) console.warn(JSON.stringify({ source: "bank_reconciliation", failures }));
    return bankResponse({ checked: outcome.length, failures }, failures ? 503 : 200);
  } catch (error) {
    return bankFailure(error);
  }
}
