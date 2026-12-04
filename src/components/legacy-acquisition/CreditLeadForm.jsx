import * as reactExports from "react";
import { Link } from "@tanstack/react-router";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Root as Root2 } from "@radix-ui/react-radio-group";
import { Item as Item2 } from "@radix-ui/react-radio-group";
import { Indicator as Indicator } from "@radix-ui/react-radio-group";
import { CircleCheck } from "lucide-react";
import { MessageCircle } from "lucide-react";
import { CircleAlert } from "lucide-react";
import { LoaderCircle } from "lucide-react";
import { ChevronRight } from "lucide-react";
import { Circle } from "lucide-react";
const RadioGroup = reactExports.forwardRef(({ className, ...props }, ref) => {
  return <Root2 className={cn("grid gap-2", className)} {...props} ref={ref} />;
});
RadioGroup.displayName = Root2.displayName;
const RadioGroupItem = reactExports.forwardRef(({ className, ...props }, ref) => {
  return (
    <Item2
      ref={ref}
      className={cn(
        "aspect-square h-4 w-4 rounded-full border border-primary text-primary shadow focus:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <Indicator className="flex items-center justify-center">
        <Circle className="h-3.5 w-3.5 fill-primary" />
      </Indicator>
    </Item2>
  );
});
RadioGroupItem.displayName = Item2.displayName;
const CREDIT_PURPOSES = [
  {
    value: "capital_giro",
    label: "Capital de giro",
  },
  {
    value: "quitar_dividas",
    label: "Quitar dívidas",
  },
  {
    value: "investir_negocio",
    label: "Investir no negócio",
  },
  {
    value: "comprar_imovel",
    label: "Comprar um imóvel",
  },
  {
    value: "construcao_reforma",
    label: "Construção ou reforma",
  },
  {
    value: "uso_pessoal",
    label: "Uso pessoal",
  },
  {
    value: "outra",
    label: "Outra finalidade",
  },
];
const INCOME_RANGES = [
  "Até R$ 5.000",
  "De R$ 5.001 a R$ 10.000",
  "De R$ 10.001 a R$ 30.000",
  "De R$ 30.001 a R$ 100.000",
  "Acima de R$ 100.000",
];
const CONTACT_WINDOWS = ["Manhã", "Tarde", "Noite", "Qualquer horário"];
const WHATSAPP_NUMBER = "";
const WHATSAPP_MESSAGE =
  "Olá, quero falar com um especialista sobre uma solicitação de análise de crédito.";
const initialForm = {
  fullName: "",
  whatsapp: "",
  cityState: "",
  clientType: "",
  desiredCredit: "",
  creditPurpose: "",
  hasProperty: "",
  propertyValue: "",
  monthlyIncomeRange: "",
  bestContactTime: "",
  consent: false,
};
function CreditLeadForm() {
  const [form, setForm] = reactExports.useState(initialForm);
  const [errors, setErrors] = reactExports.useState({});
  const [submitting, setSubmitting] = reactExports.useState(false);
  const [submitted, setSubmitted] = reactExports.useState(false);
  const shouldAskPropertyValue = form.hasProperty === "sim" || form.hasProperty === "terceiro";
  const completed = reactExports.useMemo(() => {
    const required = [
      form.fullName,
      form.whatsapp,
      form.cityState,
      form.clientType,
      form.desiredCredit,
      form.creditPurpose,
      form.hasProperty,
      form.monthlyIncomeRange,
      form.bestContactTime,
      form.consent ? "ok" : "",
    ];
    if (shouldAskPropertyValue) required.push(form.propertyValue);
    return required.filter(Boolean).length / required.length;
  }, [form, shouldAskPropertyValue]);
  function update(key, value) {
    setForm((current) => ({
      ...current,
      [key]: value,
    }));
    setErrors((current) => {
      const next = {
        ...current,
      };
      delete next[key];
      return next;
    });
  }
  function validate() {
    const next = {};
    if (form.fullName.trim().split(/\s+/).length < 2) next.fullName = "Informe nome e sobrenome.";
    if (onlyDigits(form.whatsapp).length < 10) next.whatsapp = "Informe um WhatsApp com DDD.";
    if (form.cityState.trim().length < 3) next.cityState = "Informe cidade e estado.";
    if (!form.clientType) next.clientType = "Selecione PF ou PJ.";
    if (parseMoney(form.desiredCredit) <= 0) next.desiredCredit = "Informe o valor desejado.";
    if (!form.creditPurpose) next.creditPurpose = "Selecione a finalidade.";
    if (!form.hasProperty) next.hasProperty = "Selecione uma opção.";
    if (shouldAskPropertyValue && parseMoney(form.propertyValue) <= 0) {
      next.propertyValue = "Informe o valor aproximado do imóvel.";
    }
    if (!form.monthlyIncomeRange) next.monthlyIncomeRange = "Selecione a renda ou faturamento.";
    if (!form.bestContactTime) next.bestContactTime = "Selecione o melhor horário.";
    if (!form.consent) next.consent = "O aceite é necessário para enviar a solicitação.";
    setErrors(next);
    return Object.keys(next).length === 0;
  }
  async function submit(event) {
    event.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    try {
      const searchParams =
        typeof window !== "undefined"
          ? Object.fromEntries(new URLSearchParams(window.location.search))
          : {};
      const response = await fetch("/api/leads/public", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          full_name: form.fullName,
          whatsapp: form.whatsapp,
          city_state: form.cityState,
          client_type: form.clientType,
          desired_credit: parseMoney(form.desiredCredit),
          credit_purpose: form.creditPurpose,
          has_property: form.hasProperty,
          property_value: shouldAskPropertyValue ? parseMoney(form.propertyValue) : null,
          monthly_income_range: form.monthlyIncomeRange,
          best_contact_time: form.bestContactTime,
          consent: form.consent,
          submitted_at: new Date().toISOString(),
          submission_page: typeof window !== "undefined" ? window.location.href : "/credito",
          utm: pickUtm(searchParams),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Não foi possível enviar a solicitação.");
      setSubmitted(true);
      setForm(initialForm);
    } catch (error) {
      setErrors({
        form: error instanceof Error ? error.message : "Não foi possível enviar a solicitação.",
      });
    } finally {
      setSubmitting(false);
    }
  }
  if (submitted) {
    return (
      <main className="min-h-screen bg-[#f7f7f4] text-black">
        <section className="mx-auto flex min-h-screen w-full max-w-3xl flex-col items-center justify-center px-5 py-12 text-center">
          <div className="mb-8 flex h-16 w-16 items-center justify-center rounded-full bg-[#FDB733] text-black">
            <CircleCheck className="h-8 w-8" />
          </div>
          <BrandLogo variant="dark" className="mb-8 h-10" />
          <h1 className="text-3xl font-bold tracking-tight md:text-5xl">
            Solicitação enviada com sucesso!
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-black/70 md:text-lg">
            Nossa equipe analisará as informações e entrará em contato pelo WhatsApp informado.
          </p>
          <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Button asChild className="h-12 bg-[#FDB733] px-6 text-black hover:bg-[#e7a526]">
              <a href={createWhatsAppUrl()} target="_blank" rel="noreferrer">
                <MessageCircle className="mr-2 h-4 w-4" />
                Falar com um especialista pelo WhatsApp
              </a>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-12 border-black/15 bg-white text-black hover:bg-black/5"
              onClick={() => setSubmitted(false)}
            >
              Enviar nova solicitação
            </Button>
          </div>
        </section>
      </main>
    );
  }
  return (
    <main className="min-h-screen bg-[#f7f7f4] text-black">
      <section className="mx-auto grid min-h-screen w-full max-w-6xl gap-8 px-4 py-5 md:px-8 lg:grid-cols-[0.78fr_1.22fr] lg:py-8">
        <aside className="flex flex-col justify-between rounded-lg bg-black p-6 text-white md:p-8">
          <div>
            <BrandLogo variant="light" className="h-9" />
            <div className="mt-10 inline-flex rounded-full border border-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-[#FDB733]">
              Análise inicial de crédito
            </div>
            <h1 className="mt-5 text-3xl font-bold leading-tight tracking-tight md:text-5xl">
              Crédito com garantia para quem quer decidir com segurança.
            </h1>
            <p className="mt-5 text-base leading-7 text-white/68">
              Preencha os dados principais para a equipe da Ferreira Costa Capital avaliar o perfil
              inicial e retornar pelo WhatsApp.
            </p>
          </div>
          <div className="mt-10 rounded-md border border-white/12 bg-white/[0.04] p-4 text-sm leading-6 text-white/70">
            O envio representa apenas uma solicitação de análise inicial. Não há promessa de
            aprovação, taxa ou liberação de crédito.
          </div>
        </aside>
        <form method="post" onSubmit={submit} className="rounded-lg bg-white p-4 shadow-sm md:p-7">
          <div className="mb-7">
            <div className="mb-3 flex items-center justify-between gap-3 text-sm">
              <span className="font-semibold">Progresso do formulário</span>
              <span className="text-black/60">{Math.round(completed * 100)}%</span>
            </div>
            <div className="h-2 rounded-full bg-black/10">
              <div
                className="h-full rounded-full bg-[#FDB733] transition-all"
                style={{
                  width: `${Math.max(8, completed * 100)}%`,
                }}
              />
            </div>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <TextField
              label="Qual é o seu nome completo?"
              value={form.fullName}
              error={errors.fullName}
              onChange={(value) => update("fullName", value)}
              autoComplete="name"
              className="md:col-span-2"
            />
            <TextField
              label="Qual é o seu WhatsApp?"
              value={form.whatsapp}
              error={errors.whatsapp}
              onChange={(value) => update("whatsapp", formatPhone(value))}
              inputMode="tel"
              autoComplete="tel"
            />
            <TextField
              label="Em qual cidade e estado você mora?"
              value={form.cityState}
              error={errors.cityState}
              onChange={(value) => update("cityState", value)}
              placeholder="Ex.: Salvador, BA"
              autoComplete="address-level2"
            />
            <ChoiceField
              label="Você está buscando crédito como:"
              value={form.clientType}
              error={errors.clientType}
              options={[
                {
                  value: "PF",
                  label: "Pessoa Física",
                },
                {
                  value: "PJ",
                  label: "Pessoa Jurídica",
                },
              ]}
              onChange={(value) => update("clientType", value)}
            />
            <TextField
              label="Qual valor de crédito você precisa?"
              value={form.desiredCredit}
              error={errors.desiredCredit}
              onChange={(value) => update("desiredCredit", formatMoney(value))}
              inputMode="numeric"
            />
            <ChoiceField
              label="Para qual finalidade você precisa do crédito?"
              value={form.creditPurpose}
              error={errors.creditPurpose}
              options={CREDIT_PURPOSES}
              onChange={(value) => update("creditPurpose", value)}
              className="md:col-span-2"
            />
            <ChoiceField
              label="Você possui um imóvel que pode ser utilizado como garantia?"
              value={form.hasProperty}
              error={errors.hasProperty}
              options={[
                {
                  value: "sim",
                  label: "Sim",
                },
                {
                  value: "nao",
                  label: "Não",
                },
                {
                  value: "terceiro",
                  label: "O imóvel está em nome de outra pessoa",
                },
              ]}
              onChange={(value) => {
                update("hasProperty", value);
                if (value === "nao") update("propertyValue", "");
              }}
              className="md:col-span-2"
            />
            {shouldAskPropertyValue && (
              <TextField
                label="Qual é o valor aproximado do imóvel?"
                value={form.propertyValue}
                error={errors.propertyValue}
                onChange={(value) => update("propertyValue", formatMoney(value))}
                inputMode="numeric"
                className="md:col-span-2"
              />
            )}
            <ChoiceField
              label="Qual é a sua renda ou faturamento mensal aproximado?"
              value={form.monthlyIncomeRange}
              error={errors.monthlyIncomeRange}
              options={INCOME_RANGES.map((label) => ({
                value: label,
                label,
              }))}
              onChange={(value) => update("monthlyIncomeRange", value)}
              className="md:col-span-2"
            />
            <ChoiceField
              label="Qual é o melhor horário para entrarmos em contato?"
              value={form.bestContactTime}
              error={errors.bestContactTime}
              options={CONTACT_WINDOWS.map((label) => ({
                value: label,
                label,
              }))}
              onChange={(value) => update("bestContactTime", value)}
              className="md:col-span-2"
            />
          </div>
          <div className="mt-6 rounded-md border border-black/10 bg-[#f8f8f6] p-4">
            <label className="flex items-start gap-3 text-sm leading-6 text-black/75">
              <Checkbox
                checked={form.consent}
                onCheckedChange={(checked) => update("consent", checked === true)}
                className="mt-1 border-black/30 data-[state=checked]:bg-[#FDB733] data-[state=checked]:text-black"
              />
              <span>
                Autorizo a Ferreira Costa Capital a entrar em contato comigo e utilizar os dados
                informados para análise inicial da solicitação de crédito, conforme a{" "}
                <Link to="/privacidade" className="font-semibold underline underline-offset-4">
                  Política de Privacidade
                </Link>
                .
              </span>
            </label>
            {errors.consent && <FieldError message={errors.consent} />}
          </div>
          {errors.form && (
            <div className="mt-5 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              <CircleAlert className="mt-0.5 h-4 w-4 flex-shrink-0" />
              {errors.form}
            </div>
          )}
          <Button
            type="submit"
            disabled={submitting}
            className="mt-6 h-14 w-full bg-[#FDB733] text-base font-bold text-black hover:bg-[#e7a526]"
          >
            {submitting ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : null}Solicitar
            análise de crédito{!submitting ? <ChevronRight className="ml-2 h-5 w-5" /> : null}
          </Button>
        </form>
      </section>
    </main>
  );
}
function TextField({ label, value, onChange, error, className, ...props }) {
  const id = reactExports.useId();
  return (
    <div className={cn("space-y-2", className)}>
      <Label htmlFor={id} className="text-sm font-semibold text-black">
        {label}
      </Label>
      <Input
        id={id}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-12 border-black/15 bg-white text-base text-black placeholder:text-black/35 focus-visible:ring-[#FDB733]"
        {...props}
      />
      {error && <FieldError id={`${id}-error`} message={error} />}
    </div>
  );
}
function ChoiceField({ label, value, onChange, options, error, className }) {
  const id = reactExports.useId();
  return (
    <div className={cn("space-y-3", className)}>
      <p id={id} className="text-sm font-semibold text-black">
        {label}
      </p>
      <RadioGroup
        aria-labelledby={id}
        aria-describedby={error ? `${id}-error` : undefined}
        aria-invalid={!!error}
        value={value}
        onValueChange={onChange}
        className="grid gap-2 sm:grid-cols-2"
      >
        {options.map((option) => (
          <label
            className={cn(
              "flex min-h-12 cursor-pointer items-center gap-3 rounded-md border border-black/12 bg-white px-3 py-2 text-sm font-medium text-black transition-colors hover:border-[#FDB733]",
              value === option.value && "border-[#FDB733] bg-[#FDB733]/12",
            )}
            key={option.value}
          >
            <RadioGroupItem value={option.value} className="border-black/30 text-black" />
            <span>{option.label}</span>
          </label>
        ))}
      </RadioGroup>
      {error && <FieldError id={`${id}-error`} message={error} />}
    </div>
  );
}
function FieldError({ message, id }) {
  return (
    <p id={id} className="mt-2 flex items-center gap-1.5 text-xs font-medium text-red-700">
      <CircleAlert className="h-3.5 w-3.5" />
      {message}
    </p>
  );
}
function onlyDigits(value) {
  return value.replace(/\D/g, "");
}
function formatPhone(value) {
  const digits = onlyDigits(value).slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}
function formatMoney(value) {
  const digits = onlyDigits(value);
  if (!digits) return "";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  }).format(Number(digits));
}
function parseMoney(value) {
  return Number(onlyDigits(value) || 0);
}
function pickUtm(params) {
  return {
    utm_source: params.utm_source ?? null,
    utm_medium: params.utm_medium ?? null,
    utm_campaign: params.utm_campaign ?? null,
    utm_term: params.utm_term ?? null,
    utm_content: params.utm_content ?? null,
    ref: params.ref ?? null,
  };
}
function createWhatsAppUrl() {
  const phone = onlyDigits(WHATSAPP_NUMBER);
  return `https://wa.me/${phone}?text=${encodeURIComponent(WHATSAPP_MESSAGE)}`;
}
export { CreditLeadForm };
