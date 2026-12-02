import { randomBytes } from "node:crypto";

export const privateHeaders = {
  "Cache-Control": "no-store, private",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

export const opaque = () => randomBytes(32).toString("base64url");

export function redirectTo(url: string) {
  return new Response(null, { status: 303, headers: { ...privateHeaders, Location: url } });
}

// The fragment is stripped before submitting the fields in a same-origin request body.
export function fragmentBridge(fields: string[], recoveryPath: string, returnOrigin: string) {
  const nonce = opaque();
  const script = `const fields = new URLSearchParams(location.hash.slice(1));
history.replaceState(null, "", location.pathname);
const form = document.createElement("form");
form.method = "post";
form.action = location.pathname;
for (const name of ${JSON.stringify(fields)}) {
  const value = fields.get(name);
  if (!value || !/^[A-Za-z0-9_-]{43}$/.test(value)) {
    location.replace(${JSON.stringify(recoveryPath)});
    throw new Error("invalid_flow");
  }
  const input = document.createElement("input");
  input.type = "hidden";
  input.name = name;
  input.value = value;
  form.append(input);
}
document.body.append(form);
form.submit();`;
  return new Response(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Acesso integrado</title></head><body><p role="status">Confirmando acesso integrado…</p><noscript><a href="${recoveryPath}">Voltar ao acesso integrado</a></noscript><script nonce="${nonce}">${script}</script></body></html>`,
    {
      headers: {
        ...privateHeaders,
        "Referrer-Policy": "same-origin",
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; form-action 'self' ${returnOrigin}; base-uri 'none'; frame-ancestors 'none'`,
      },
    },
  );
}
