import {
  canRefer,
  readPartner,
  readPartnerReceipt,
  receiveReferral,
} from "@/lib/partner-operations/projection.server";
import { referral } from "@/lib/partner-operations/contract";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  asRecord,
  claimsOf,
  configuredOrigin,
  exact,
  field,
  PORTAL,
  PROTOCOL,
  readSmallBody,
  RECENT_SECONDS,
  REVISION,
  scopeOf,
  SECRET,
  SOURCE,
  UUID,
  type Claims,
} from "./contract";
import { fragmentBridge, opaque, privateHeaders, redirectTo } from "./browser";
import {
  allowedPilot,
  CREDIT_STATES,
  financeFlag,
  receipt,
} from "@/lib/credit-integration/contract";
import { financeConfig } from "@/lib/credit-integration/protocol";
import { financeRpc } from "@/lib/credit-integration/service.server";
import { portalPage, type PortalCredit, type PortalView } from "./view.server";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const flowCookie = "capital_portal_flow";
const confirmationCookie = "capital_portal_confirmation";
const sessionCookie = "capital_portal_session";
const SESSION_SECONDS = 8 * 60 * 60;

function configuration() {
  const test = process.env.IDENTITY_ENVIRONMENT === "test";
  const issuer = configuredOrigin(process.env.IDENTITY_ISSUER, test);
  const audience = configuredOrigin(process.env.IDENTITY_AUDIENCE, test);
  const token = process.env.IDENTITY_ISSUER_SERVICE_TOKEN;
  const notice = process.env.IDENTITY_NOTICE_VERSION;
  if (
    !issuer ||
    !audience ||
    issuer === audience ||
    (!test && new URL(issuer).hostname === new URL(audience).hostname) ||
    !token ||
    !SECRET.test(token) ||
    !notice ||
    !/^[a-z0-9][a-z0-9.-]{2,40}$/.test(notice) ||
    (!test && notice.startsWith("draft")) ||
    !process.env.SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  )
    return null;
  return { issuer, audience, token, notice, callback: audience + PORTAL + "/callback" };
}

type Config = NonNullable<ReturnType<typeof configuration>>;
const enabled = (flag: string) => process.env[flag] === "true";

function cookiesFrom(request: Request, name: string) {
  const value = request.headers
    .get("cookie")
    ?.split(/;\s*/)
    .find((pair) => pair.startsWith(name + "="))
    ?.slice(name.length + 1);
  return value && SECRET.test(value) ? value : null;
}

function setCookie(response: Response, cfg: Config, name: string, value: string, maxAge: number) {
  response.headers.append(
    "Set-Cookie",
    `${name}=${value}; Max-Age=${maxAge}; Path=${PORTAL}; HttpOnly; SameSite=Lax${cfg.audience.startsWith("https:") ? "; Secure" : ""}`,
  );
  return response;
}

async function rpc(name: string, args?: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await (supabaseAdmin as SupabaseClient).rpc(name, args);
  if (error) throw new Error("identity_storage");
  return data;
}

async function source(cfg: Config, operation: string, params: object) {
  const response = await fetch(cfg.issuer + SOURCE + "/service/" + operation, {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(3500),
    headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      version: PROTOCOL,
      issuer: cfg.issuer,
      audience: cfg.audience,
      callback: cfg.callback,
      ...params,
    }),
  });
  if (!response.ok) throw new Error("identity_source");
  const result = asRecord(await response.json());
  if (
    operation !== "prepare" &&
    (result.version !== PROTOCOL ||
      result.issuer !== cfg.issuer ||
      result.audience !== cfg.audience)
  ) {
    throw new Error("identity_context");
  }
  return result;
}

async function live(cfg: Config, claims: Claims) {
  const status = await source(cfg, "status", scopeOf(asRecord(claims)));
  if (status.active === true) return { active: true, revision: null };
  if (status.active !== false) throw new Error("identity_source");
  return {
    active: false,
    revision: status.revision === null ? null : field(status.revision, REVISION),
  };
}

function view(cfg: Config | null, state: PortalView) {
  return portalPage(cfg?.issuer, state);
}

async function start(cfg: Config, form: URLSearchParams) {
  const launch = field(form.get("pedido"), SECRET);
  const state = opaque();
  const verifier = opaque();
  const browser = opaque();
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const prepared = await source(cfg, "prepare", { launch, state, challenge });
  if (prepared.ready !== true) throw new Error("identity_prepare");
  if (
    (await rpc("identity_portal_flow_create", {
      p_browser: hash(browser),
      p_launch: launch,
      p_state: state,
      p_verifier: verifier,
    })) !== true
  )
    throw new Error("identity_storage");

  const fragment = new URLSearchParams({ pedido: launch, state });
  return setCookie(
    redirectTo(cfg.issuer + SOURCE + "/authorize#" + fragment),
    cfg,
    flowCookie,
    browser,
    180,
  );
}

function grant(cfg: Config, claims: Claims, token: string) {
  return {
    p_issuer: cfg.issuer,
    p_claims: claims,
    p_session: hash(token),
    p_notice: cfg.notice,
    p_provision: enabled("IDENTITY_PROVISIONING_ENABLED"),
  };
}

async function callback(cfg: Config, req: Request, form: URLSearchParams) {
  const browser = cookiesFrom(req, flowCookie);
  if (!browser) return view(cfg, { status: "expired" });
  const state = field(form.get("state"), SECRET);
  const code = field(form.get("code"), SECRET);
  const pending = await rpc("identity_portal_flow_take", {
    p_browser: hash(browser),
    p_state: state,
  });
  if (!pending) return view(cfg, { status: "expired" });
  const flow = asRecord(pending);
  const exchanged = await source(cfg, "exchange", {
    code,
    state,
    launch: flow.launch,
    verifier: flow.verifier,
  });
  const claims = claimsOf(exchanged.claims);
  if (!(await live(cfg, claims)).active) return view(cfg, { status: "revoked" });
  const token = opaque();
  const confirm = opaque();
  const result = await rpc("identity_portal_receive", {
    ...grant(cfg, claims, token),
    p_confirmation: hash(confirm),
  });
  const response = setCookie(redirectTo(PORTAL), cfg, flowCookie, "", 0);
  if (result === "active") return setCookie(response, cfg, sessionCookie, token, SESSION_SECONDS);
  if (result === "confirm") {
    const next = setCookie(redirectTo(PORTAL + "/confirmar"), cfg, flowCookie, "", 0);
    return setCookie(next, cfg, confirmationCookie, confirm, 180);
  }
  return view(cfg, { status: result === "revoked" ? "revoked" : "unavailable" });
}

async function confirmation(cfg: Config, req: Request, take: boolean) {
  const pending = cookiesFrom(req, confirmationCookie);
  if (!pending) return view(cfg, { status: "expired" });
  const result = await rpc("identity_portal_confirmation", {
    p_token: hash(pending),
    p_take: take,
  });
  if (!result) return view(cfg, { status: "expired" });
  const claims = claimsOf(result);
  if (!(await live(cfg, claims)).active) return view(cfg, { status: "revoked" });
  if (!take) return view(cfg, { status: "confirm", claims });

  const token = opaque();
  const opened = await rpc("identity_portal_accept", grant(cfg, claims, token));
  if (opened !== "active")
    return view(cfg, { status: opened === "revoked" ? "revoked" : "unavailable" });
  const response = setCookie(redirectTo(PORTAL), cfg, confirmationCookie, "", 0);
  return setCookie(response, cfg, sessionCookie, token, SESSION_SECONDS);
}

function recent(claims: Claims) {
  return Date.now() / 1000 - claims.authenticated_at <= RECENT_SECONDS;
}

async function readPortal(cfg: Config, sessionHash: string) {
  const result = await rpc("identity_portal_read", {
    p_token: sessionHash,
    p_issuer: cfg.issuer,
    p_notice: cfg.notice,
  });
  return result ? asRecord(result) : { status: "expired" };
}

async function validated(cfg: Config, req: Request) {
  const token = cookiesFrom(req, sessionCookie);
  if (!token) return { status: "expired" as const };
  const sessionHash = hash(token);
  const first = await readPortal(cfg, sessionHash);
  if (first.status !== "active")
    return { status: first.status === "revoked" ? ("revoked" as const) : ("expired" as const) };
  const claims = claimsOf(first);
  const status = await live(cfg, claims);
  if (!status.active) {
    await rpc("identity_portal_reconcile", {
      p_token: sessionHash,
      p_issuer: cfg.issuer,
      p_new_revision: status.revision,
    });
    return { status: "revoked" as const };
  }
  // Local suspension or logout may have completed during the backchannel request.
  const latest = await readPortal(cfg, sessionHash);
  if (latest.status !== "active") return { status: "revoked" as const };
  return { status: "active" as const, claims, sessionHash, linked: latest.linked === true };
}

async function linkLegacy(cfg: Config, form: URLSearchParams, sessionHash: string, origin: Claims) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return false;
  const email = field(form.get("email"), /^[^\s@]{1,190}@[^\s@]{1,63}$/);
  const password = field(form.get("password"), /^[\s\S]{1,256}$/);
  const totp = form.get("totp");
  if (
    (await rpc("identity_portal_link_budget", { p_token: sessionHash, p_issuer: cfg.issuer })) !==
    true
  )
    return false;
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: (input, init) =>
        fetch(input, { ...init, signal: AbortSignal.timeout(4000), redirect: "error" }),
    },
  });
  const signed = await client.auth.signInWithPassword({ email, password });
  if (signed.error || !signed.data.user || !signed.data.session) return false;
  try {
    const user = signed.data.user.id;
    const rule = await rpc("identity_portal_legacy_policy", { p_user: user });
    if (rule === "denied") return false;
    if (rule === "aal2") {
      const factors = await client.auth.mfa.listFactors();
      const factor = factors.data?.totp.find((item) => item.status === "verified");
      if (!factor || !totp || !/^\d{6}$/.test(totp)) return false;
      const result = await client.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp });
      if (result.error) return false;
    }
    const checked = await client.auth.getClaims();
    if (checked.error || !checked.data || checked.data.claims.sub !== user) return false;
    if (!(await live(cfg, origin)).active) return false;
    const claims = asRecord(checked.data.claims);
    return (
      (await rpc("identity_portal_link", {
        p_token: sessionHash,
        p_issuer: cfg.issuer,
        p_notice: cfg.notice,
        p_user: user,
        p_legacy_session: field(claims.session_id, UUID),
        p_aal: claims.aal,
      })) === true
    );
  } finally {
    await client.auth.signOut({ scope: "local" }).catch(() => {});
  }
}

function portalCreditEnabled(cfg: Config) {
  const finance = financeConfig();
  return (
    financeFlag("PORTAL") && finance?.issuer === cfg.issuer && finance.audience === cfg.audience
  );
}

function portalCreditScope(cfg: Config, claims: Claims) {
  return {
    p_issuer: cfg.issuer,
    p_org: claims.org,
    p_broker: claims.sub,
    p_manage: claims.role === "org_admin" || claims.role === "manager",
  };
}

const portalHistory = z.array(
  z.object({
    receipt,
    history: z.array(
      z.object({
        revision: z.number().int().positive(),
        status: z.enum(CREDIT_STATES),
        updated_at: z.string().datetime(),
      }),
    ),
  }),
);

async function portalCreditView(cfg: Config, claims: Claims): Promise<PortalCredit> {
  if (!portalCreditEnabled(cfg) || !allowedPilot(claims.org)) return { status: "unavailable" };
  try {
    const records = portalHistory.parse(
      await financeRpc("credit_finance_portal_history", portalCreditScope(cfg, claims)),
    );
    return {
      status: "ready",
      rows: records.map(({ receipt: { id, status, updated_at, revision, assigned }, history }) => ({
        id,
        status,
        updated_at,
        revision,
        assigned,
        history,
      })),
    };
  } catch {
    return { status: "temporary-error" };
  }
}

async function browserRequest(cfg: Config, req: Request, action?: string) {
  if (req.method === "GET" && action === "credito") {
    if (!enabled("IDENTITY_SESSIONS_ENABLED") || !portalCreditEnabled(cfg))
      return new Response(null, { status: 404, headers: privateHeaders });
    const session = await validated(cfg, req);
    if (session.status !== "active" || !allowedPilot(session.claims.org))
      return new Response(null, { status: 403, headers: privateHeaders });
    const data = await financeRpc("credit_finance_portal", portalCreditScope(cfg, session.claims));
    return Response.json(data, {
      headers: { ...privateHeaders, "x-content-type-options": "nosniff" },
    });
  }
  if (!enabled("IDENTITY_SESSIONS_ENABLED")) return view(cfg, { status: "unavailable" });
  if (req.method === "GET" && action === "comprovante") {
    const id = z.string().uuid().safeParse(new URL(req.url).searchParams.get("id"));
    const session = await validated(cfg, req);
    if (!id.success || session.status !== "active")
      return new Response(null, { status: 404, headers: privateHeaders });
    const { org, sub } = session.claims;
    const doc = await readPartnerReceipt(org, sub, id.data);
    if (!doc || typeof doc.file !== "string")
      return new Response(null, { status: 404, headers: privateHeaders });
    return new Response(new Uint8Array(Buffer.from(doc.file, "base64")), {
      headers: {
        ...privateHeaders,
        "content-type": "application/pdf",
        "content-disposition": 'attachment; filename="comprovante-de-repasse.pdf"',
        "x-content-type-options": "nosniff",
      },
    });
  }
  if (req.method === "GET") {
    if (action === "iniciar" && enabled("IDENTITY_EXCHANGE_ENABLED"))
      return fragmentBridge(["pedido"], PORTAL, cfg.issuer);
    if (action === "callback" && enabled("IDENTITY_EXCHANGE_ENABLED"))
      return fragmentBridge(["code", "state"], PORTAL, cfg.audience);
    if (action === "confirmar") return confirmation(cfg, req, false);
  }
  let form: URLSearchParams | undefined;
  if (req.method === "POST") {
    if (req.headers.get("origin") !== cfg.audience)
      return new Response(null, { status: 403, headers: privateHeaders });
    form = new URLSearchParams(await readSmallBody(req, "application/x-www-form-urlencoded"));
    if (action === "iniciar" && enabled("IDENTITY_EXCHANGE_ENABLED")) return start(cfg, form);
    if (action === "callback" && enabled("IDENTITY_EXCHANGE_ENABLED"))
      return callback(cfg, req, form);
    if (action === "confirmar" && form.get("accept") === "yes") return confirmation(cfg, req, true);
    if (action === "indicar") {
      const session = await validated(cfg, req);
      if (session.status !== "active" || !recent(session.claims))
        return view(cfg, { status: "expired" });
      const event = z.string().uuid().safeParse(form.get("event"));
      const value = referral.safeParse({
        origin: "partner_portal",
        product: form.get("product"),
        case_reference: form.get("case_reference"),
        requested_amount: form.get("requested_amount")?.replace(",", "."),
      });
      if (event.success && value.success) {
        try {
          if (await receiveReferral(session.claims.org, session.claims.sub, event.data, value.data))
            return redirectTo(PORTAL + "?indicacao=recebida");
        } catch {
          /* Return to the same authenticated portal. */
        }
      }
      return redirectTo(PORTAL + "?indicacao=tentar");
    }
    if (action === "sair") {
      const token = cookiesFrom(req, sessionCookie);
      if (token)
        await rpc("identity_portal_logout", { p_token: hash(token), p_issuer: cfg.issuer });
      return setCookie(redirectTo(PORTAL + "?estado=saiu"), cfg, sessionCookie, "", 0);
    }
  }
  if ((!action && req.method === "GET") || action === "vincular") {
    const session = await validated(cfg, req);
    if (session.status !== "active") {
      const loggedOut = new URL(req.url).searchParams.get("estado") === "saiu";
      return view(cfg, { status: loggedOut ? "signed-out" : session.status });
    }
    const canLink =
      enabled("IDENTITY_ACCOUNT_LINK_ENABLED") &&
      !!process.env.SUPABASE_PUBLISHABLE_KEY &&
      !session.linked;
    if (action === "vincular") {
      if (!canLink || !recent(session.claims)) return view(cfg, { status: "link-unavailable" });
      if (form) {
        return (await linkLegacy(cfg, form, session.sessionHash, session.claims))
          ? redirectTo(PORTAL)
          : view(cfg, { status: "link-conflict" });
      }
      return view(cfg, { status: "link" });
    }
    const query = new URL(req.url).searchParams;
    const cursor = (name: string) => {
      const parsed = z.string().datetime({ offset: true }).safeParse(query.get(name));
      return parsed.success ? parsed.data : undefined;
    };
    const { org, sub } = session.claims;
    const [credit, operations, statement, canSubmit, receipts] = await Promise.all([
      portalCreditView(cfg, session.claims),
      readPartner(org, sub, false, cursor("indicacoesAntes")).catch(() => null),
      readPartner(org, sub, true, cursor("extratoAntes")).catch(() => null),
      canRefer(org, sub).catch(() => false),
      readPartnerReceipt(org, sub).catch(() => null),
    ]);
    const referralResult = query.get("indicacao");
    return view(cfg, {
      status: "active",
      claims: session.claims,
      linked: session.linked,
      canLink,
      credit,
      partner: {
        operations,
        statement,
        receipts: z.array(z.string().uuid()).max(100).safeParse(receipts).data ?? [],
        referralEvent: canSubmit && recent(session.claims) ? randomUUID() : undefined,
        referralStatus:
          referralResult === "recebida"
            ? "received"
            : referralResult === "tentar"
              ? "retry"
              : undefined,
      },
    });
  }
  return new Response(null, { status: 404, headers: privateHeaders });
}

async function receiveEvent(cfg: Config, req: Request) {
  const token = process.env.IDENTITY_REVOCATION_SERVICE_TOKEN;
  const bearer = req.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  if (
    !enabled("IDENTITY_REVOCATION_ENABLED") ||
    !token ||
    !SECRET.test(token) ||
    token === cfg.token
  ) {
    return new Response(null, { status: 503, headers: privateHeaders });
  }
  if (!bearer || !timingSafeEqual(Buffer.from(bearer), Buffer.from(token))) {
    return new Response(null, { status: 401, headers: privateHeaders });
  }
  let body: Record<string, unknown>;
  try {
    body = asRecord(JSON.parse(await readSmallBody(req, "application/json")));
    exact(body, ["version", "type", "issuer", "audience", "sub", "org", "revision"]);
    if (
      body.version !== PROTOCOL ||
      body.type !== "identity.scope.changed.v1" ||
      body.issuer !== cfg.issuer ||
      body.audience !== cfg.audience
    )
      throw new Error("identity_context");
    body.sub = field(body.sub, UUID);
    body.org = field(body.org, UUID);
    body.revision = field(body.revision, REVISION);
  } catch {
    return new Response(null, { status: 400, headers: privateHeaders });
  }
  await rpc("identity_portal_revoke_scope", {
    p_issuer: cfg.issuer,
    p_sub: body.sub,
    p_org: body.org,
    p_revision: body.revision,
  });
  return new Response(null, { status: 204, headers: privateHeaders });
}

export async function portalRequest(req: Request, action?: string) {
  const cfg = configuration();
  if (!cfg) return new Response(null, { status: 404, headers: privateHeaders });
  try {
    if (action === "eventos" && req.method === "POST") return await receiveEvent(cfg, req);
    return await browserRequest(cfg, req, action);
  } catch {
    return action === "eventos" || action === "credito" || action === "comprovante"
      ? new Response(null, { status: 503, headers: privateHeaders })
      : view(cfg, { status: "unavailable" });
  }
}
