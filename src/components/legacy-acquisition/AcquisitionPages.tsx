import { Link } from "@tanstack/react-router";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Building2, House, Users } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function AcquisitionShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b">
        <nav
          aria-label="Navegação pública"
          className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-4"
        >
          <Link to="/">
            <BrandLogo className="h-8" />
          </Link>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <Link to="/formas-de-credito">Soluções de crédito</Link>
            <Link to="/seja-parceiro">Seja parceiro</Link>
            <Link to="/cliente">Portal do cliente</Link>
            <Link to="/login">Acessar plataforma Ferreira Costa Capital</Link>
          </div>
        </nav>
      </header>
      <main className="mx-auto grid max-w-6xl gap-8 px-5 py-10 sm:py-16">{children}</main>
      <footer className="border-t">
        <nav
          aria-label="Informações institucionais"
          className="mx-auto flex max-w-6xl flex-wrap gap-4 px-5 py-5 text-sm text-muted-foreground"
        >
          <Link to="/quem-somos">Quem somos</Link>
          <Link to="/privacidade">Privacidade</Link>
          <Link to="/termos-de-uso">Termos de uso</Link>
        </nav>
      </footer>
    </div>
  );
}

export function AcquisitionHome() {
  return (
    <AcquisitionShell>
      <section className="grid gap-4 rounded-2xl border bg-card p-6 sm:p-10">
        <h1 className="max-w-2xl text-3xl font-semibold tracking-tight sm:text-5xl">
          Crédito e parcerias na Ferreira Costa Capital
        </h1>
        <p className="max-w-xl text-muted-foreground">
          Escolha como quer começar. Nossa equipe acompanha a análise de crédito e orienta sobre
          documentação e próximos passos.
        </p>
      </section>
      <section className="grid gap-4 sm:grid-cols-3" aria-label="Canais de atendimento">
        <Link
          to="/credito"
          className="grid gap-3 rounded-xl border bg-card p-5 hover:border-primary"
        >
          <Building2 aria-hidden="true" className="size-6 text-primary" />
          <span className="font-semibold">Solicitar análise de crédito</span>
          <span className="text-sm text-muted-foreground">
            Indique o valor desejado e a finalidade do crédito.
          </span>
        </Link>
        <Link
          to="/financiamento-imobiliario"
          className="grid gap-3 rounded-xl border bg-card p-5 hover:border-primary"
        >
          <House aria-hidden="true" className="size-6 text-primary" />
          <span className="font-semibold">Simular financiamento imobiliário</span>
          <span className="text-sm text-muted-foreground">
            Compare cenários de entrada, valor financiado e prazo.
          </span>
        </Link>
        <Link
          to="/seja-parceiro"
          className="grid gap-3 rounded-xl border bg-card p-5 hover:border-primary"
        >
          <Users aria-hidden="true" className="size-6 text-primary" />
          <span className="font-semibold">Participar da rede de parceiros</span>
          <span className="text-sm text-muted-foreground">
            Apresente seu perfil à equipe de parcerias.
          </span>
        </Link>
      </section>
    </AcquisitionShell>
  );
}

const roles = ["Corretor de imóveis", "Imobiliária", "Correspondente bancário", "Outro"];
const network = ["Sim", "Não", "Em construção"];
const interests = ["Indicar clientes", "Conhecer produtos", "Operar como parceiro", "Outro"];

function Choice({ name, title, options }: { name: string; title: string; options: string[] }) {
  return (
    <Label className="grid gap-2">
      {title}
      <select
        name={name}
        aria-label={title}
        required
        className="min-h-11 rounded-md border bg-background px-2"
      >
        <option value="">Selecione</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </Label>
  );
}

export function ProspectPage() {
  const event = useRef("");
  const [state, setState] = useState<"editing" | "sending" | "error" | "sent">("editing");
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (state === "sending") return;
    setState("sending");
    event.current ||= crypto.randomUUID();
    const form = new FormData(e.currentTarget);
    const body = Object.fromEntries(form);
    try {
      const response = await fetch("/api/broker-prospects/public", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": event.current },
        body: JSON.stringify({
          ...body,
          lgpd_consent: form.get("lgpd_consent") === "yes",
          privacy_consent: form.get("privacy_consent") === "yes",
        }),
      });
      if (!response.ok) {
        const result: { error?: string } = await response.json().catch(() => ({}));
        if (response.status === 409) event.current = "";
        throw Error(result.error || "Não foi possível enviar a candidatura.");
      }
      setState("sent");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível enviar a candidatura.");
      setState("error");
    }
  }
  return (
    <AcquisitionShell>
      <section className="grid gap-4">
        <h1 className="text-3xl font-semibold sm:text-5xl">
          Seja parceiro da Ferreira Costa Capital
        </h1>
        <p className="max-w-xl text-muted-foreground">
          Apresente seu perfil para conversar com a equipe de parcerias sobre indicações e operações
          de crédito.
        </p>
      </section>
      {state === "sent" ? (
        <p role="status" className="rounded-xl border bg-card p-5">
          Candidatura recebida para avaliação.
        </p>
      ) : (
        <form
          method="post"
          onSubmit={(event) => void submit(event)}
          className="grid max-w-3xl gap-4 rounded-xl border bg-card p-5 sm:grid-cols-2"
        >
          <Label className="grid gap-2">
            Nome completo
            <Input name="full_name" autoComplete="name" minLength={3} maxLength={150} required />
          </Label>
          <Label className="grid gap-2">
            WhatsApp com DDD
            <Input name="phone" type="tel" autoComplete="tel" maxLength={22} required />
          </Label>
          <Label className="grid gap-2">
            E-mail
            <Input type="email" name="email" autoComplete="email" maxLength={160} required />
          </Label>
          <Label className="grid gap-2">
            Cidade
            <Input name="city" maxLength={100} required />
          </Label>
          <Label className="grid gap-2">
            UF
            <Input name="state" minLength={2} maxLength={2} required />
          </Label>
          <Choice name="role" title="Perfil profissional" options={roles} />
          <Choice name="property_clients" title="Carteira de clientes" options={network} />
          <Choice
            name="has_potential_client"
            title="Tem cliente com demanda de crédito?"
            options={["Sim", "Não"]}
          />
          <Choice name="qualification_interest" title="Principal interesse" options={interests} />
          <div className="grid gap-3 sm:col-span-2">
            <Label className="flex items-center gap-2">
              <input type="checkbox" name="lgpd_consent" value="yes" required />
              Autorizo o contato da equipe sobre esta candidatura.
            </Label>
            <Label className="flex items-center gap-2">
              <input type="checkbox" name="privacy_consent" value="yes" required />
              <span>
                Li a{" "}
                <Link to="/privacidade" className="underline">
                  Política de Privacidade
                </Link>
                .
              </span>
            </Label>
            <input name="website" hidden tabIndex={-1} autoComplete="off" />
            {state === "error" && <p role="alert">{error}</p>}
            <Button type="submit" disabled={state === "sending"} className="w-fit">
              {state === "sending" ? "Enviando…" : "Enviar candidatura"}
            </Button>
          </div>
        </form>
      )}
    </AcquisitionShell>
  );
}

export function AboutCapital() {
  return (
    <AcquisitionShell>
      <h1 className="text-3xl font-semibold">Quem somos</h1>
      <div className="max-w-2xl space-y-3 text-muted-foreground">
        <p>
          A Ferreira Costa Capital conecta clientes a alternativas de crédito e acompanha parceiros
          imobiliários na organização de oportunidades e documentação.
        </p>
        <p>
          As instituições financeiras analisam as solicitações de acordo com os critérios e
          condições de cada operação.
        </p>
      </div>
      <Link to="/credito" className="w-fit underline">
        Solicitar atendimento
      </Link>
    </AcquisitionShell>
  );
}
