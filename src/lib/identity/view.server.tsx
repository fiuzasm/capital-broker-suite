import { PartnerPortal, type PartnerPortalView } from "@/lib/partner-operations/portal-view";
import { renderToStaticMarkup } from "react-dom/server";
import appCss from "../../styles.css?url";
import { PORTAL, type Claims } from "./contract";
import { privateHeaders } from "./browser";
import { statusLabels } from "@/lib/credit-integration/labels";
import { fmtDate } from "@/lib/format";

type PortalEvent = { revision: number; status: keyof typeof statusLabels; updated_at: string };
export type PortalCredit =
  | { status: "unavailable" | "temporary-error" }
  | {
      status: "ready";
      rows: (PortalEvent & { id: string; assigned: boolean; history: PortalEvent[] })[];
    };

type Notice =
  "unavailable" | "expired" | "revoked" | "signed-out" | "link-unavailable" | "link-conflict";
export type PortalView =
  | { status: Notice | "link" }
  | { status: "confirm"; claims: Claims }
  | {
      status: "active";
      claims: Claims;
      linked: boolean;
      canLink: boolean;
      credit: PortalCredit;
      partner?: PartnerPortalView;
    };

const notices: Record<Notice, string> = {
  unavailable: "O acesso integrado está indisponível. Volte à FCC Imob e tente novamente.",
  expired: "A sessão ou solicitação expirou. Inicie um novo acesso pelo painel da FCC Imob.",
  revoked:
    "O acesso a esta organização foi revogado. Procure o responsável pela organização ou o suporte.",
  "signed-out": "Você saiu da área integrada.",
  "link-unavailable":
    "Inicie um novo acesso pela FCC Imob para confirmar sua identidade antes de vincular uma conta.",
  "link-conflict":
    "Não foi possível comprovar ou vincular a conta. Confira os dados e fale com o suporte se o problema persistir.",
};

const action =
  "inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground outline-offset-4";
const input = "mt-1 block w-full rounded-md border border-input bg-background px-3 py-2";

function PortalCreditPanel({ credit }: { credit: PortalCredit }) {
  return (
    <section
      className="min-w-0 space-y-4 rounded-xl border bg-card p-5 sm:p-7"
      aria-labelledby="portal-credit-title"
    >
      <h2 id="portal-credit-title" className="font-serif text-2xl font-semibold">
        Acompanhamento de crédito
      </h2>
      {credit.status === "unavailable" && (
        <p className="text-sm text-muted-foreground" role="status">
          A consulta de crédito está indisponível para esta organização.
        </p>
      )}
      {credit.status === "temporary-error" && (
        <div role="alert" className="space-y-2 text-sm">
          <p>Não foi possível consultar as oportunidades agora.</p>
          <a className="inline-flex min-h-11 items-center underline" href={PORTAL}>
            Tentar novamente
          </a>
        </div>
      )}
      {credit.status === "ready" &&
        (credit.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhuma oportunidade de crédito disponível.
          </p>
        ) : (
          <ul className="divide-y">
            {credit.rows.map((row) => (
              <li key={row.id} className="grid gap-2 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{statusLabels[row.status]}</p>
                  <span className="rounded-full bg-muted px-2 py-1 text-xs">
                    Revisão {row.revision}
                  </span>
                </div>
                <p className="break-all text-sm text-muted-foreground">Referência {row.id}</p>
                <p className="text-sm text-muted-foreground">
                  Atualizada em {fmtDate(row.updated_at)} ·{" "}
                  {row.assigned
                    ? "Com responsável no atendimento"
                    : "Sem responsável no atendimento"}
                </p>
                {row.history.length > 0 && (
                  <details>
                    <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary underline">
                      Histórico de atendimento
                    </summary>
                    <ol className="space-y-2 border-l pl-4 text-sm">
                      {row.history.map((event) => (
                        <li key={event.revision}>
                          {statusLabels[event.status]} · {fmtDate(event.updated_at)}
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}

function PortalContent({ state }: { state: PortalView }) {
  if (state.status === "confirm") {
    return (
      <>
        <h2 className="text-xl font-semibold">Confirme o primeiro acesso</h2>
        <p className="text-sm text-muted-foreground">
          A Ferreira Costa Capital usa seu nome e sua organização para identificar e administrar
          este acesso.
        </p>
        <dl className="space-y-2 rounded-md border p-3 text-sm">
          <div>
            <dt className="font-medium">Nome</dt>
            <dd>{state.claims.name}</dd>
          </div>
          <div>
            <dt className="font-medium">Organização</dt>
            <dd>{state.claims.organization}</dd>
          </div>
        </dl>
        <form method="post" action={PORTAL + "/confirmar"}>
          <button className={action} name="accept" value="yes">
            Confirmar acesso
          </button>
        </form>
      </>
    );
  }
  if (state.status === "active") {
    return (
      <>
        <h2 className="text-xl font-semibold">Seu acesso integrado</h2>
        <dl className="space-y-3 rounded-md border p-4 text-sm break-words">
          <div>
            <dt className="font-medium">Nome</dt>
            <dd>{state.claims.name}</dd>
          </div>
          <div>
            <dt className="font-medium">Organização autorizada</dt>
            <dd>{state.claims.organization}</dd>
          </div>
          <div>
            <dt className="font-medium">Acesso</dt>
            <dd>Ativo nesta organização</dd>
          </div>
          <div>
            <dt className="font-medium">Conta existente</dt>
            <dd>{state.linked ? "Vinculada" : "Sem vínculo"}</dd>
          </div>
        </dl>
        <p className="text-sm text-muted-foreground">
          Esta área identifica seu acesso. A aprovação de parceria segue um processo próprio.
        </p>
        {state.canLink && (
          <a className="text-sm font-medium text-primary underline" href={PORTAL + "/vincular"}>
            Vincular conta existente
          </a>
        )}
        <form method="post" action={PORTAL + "/sair"}>
          <button className={action}>Sair da área integrada</button>
        </form>
      </>
    );
  }
  if (state.status === "link") {
    return (
      <>
        <h2 className="text-xl font-semibold">Vincular conta existente</h2>
        <p className="text-sm text-muted-foreground">
          Confirme sua conta da Ferreira Costa Capital. Se houver um conflito de vínculo, fale com o
          suporte.
        </p>
        <form method="post" action={PORTAL + "/vincular"} className="space-y-3">
          <label className="block text-sm">
            E-mail da conta
            <input
              className={input}
              type="email"
              name="email"
              required
              autoComplete="username"
              maxLength={254}
            />
          </label>
          <label className="block text-sm">
            Senha
            <input
              className={input}
              type="password"
              name="password"
              required
              autoComplete="current-password"
              maxLength={256}
            />
          </label>
          <label className="block text-sm">
            Código do autenticador, quando exigido
            <input
              className={input}
              name="totp"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
            />
          </label>
          <button className={action}>Confirmar vínculo</button>
        </form>
        <a href={PORTAL} className="text-sm underline">
          Cancelar
        </a>
      </>
    );
  }
  return (
    <p className="text-sm" role="status">
      {notices[state.status]}
    </p>
  );
}

export function portalPage(issuer: string | undefined, state: PortalView) {
  const html = renderToStaticMarkup(
    <html lang="pt-BR">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        {state.status === "active" && <meta httpEquiv="refresh" content="60" />}
        <title>Área integrada | Ferreira Costa Capital</title>
        <link rel="stylesheet" href={appCss} />
      </head>
      <body className="min-h-screen bg-background text-foreground">
        <main
          className={`mx-auto space-y-5 px-4 py-8 sm:px-6 sm:py-14 ${state.status === "active" ? "max-w-6xl" : "max-w-xl"}`}
        >
          <header className="border-b pb-5">
            <p className="text-sm font-medium text-primary">Ferreira Costa Capital</p>
            <h1 className="mt-2 font-serif text-3xl font-semibold sm:text-4xl">Portal externo</h1>
          </header>
          <div
            className={`grid items-start gap-4 ${state.status === "active" ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]" : ""}`}
          >
            <div className="min-w-0 space-y-4 rounded-xl border bg-card p-5 sm:p-7">
              <PortalContent state={state} />
            </div>
            {state.status === "active" && <PortalCreditPanel credit={state.credit} />}
            {state.status === "active" && state.partner && <PartnerPortal data={state.partner} />}
          </div>
          {issuer && (
            <a
              className="inline-flex min-h-11 items-center text-sm text-primary underline"
              href={issuer + "/"}
            >
              Voltar à FCC Imob
            </a>
          )}
        </main>
      </body>
    </html>,
  );
  return new Response("<!doctype html>" + html, {
    status: state.status === "unavailable" ? 503 : state.status === "revoked" ? 403 : 200,
    headers: {
      ...privateHeaders,
      "Referrer-Policy": "same-origin",
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}
