import * as reactExports from "react";
import { Link } from "@tanstack/react-router";
import { createSubmissionId } from "@/lib/legacy-acquisition/financing.js";
import { calculateFinancingSimulation } from "@/lib/legacy-acquisition/financing.js";
import { FINANCING_WHATSAPP } from "@/lib/legacy-acquisition/financing.js";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { onlyDigits$1 } from "@/lib/legacy-acquisition/financing.js";
import { financingSimulationConfig } from "@/lib/legacy-acquisition/financing.js";
import { financingLeadSchema } from "@/lib/legacy-acquisition/financing.js";
import { CONSENT_TEXT_VERSION } from "@/lib/legacy-acquisition/financing.js";
import { Checkbox } from "@/components/ui/checkbox";
import { ArrowRight } from "lucide-react";
import { X } from "lucide-react";
import { Menu } from "lucide-react";
import { MessageCircle } from "lucide-react";
import { Check } from "lucide-react";
import { Handshake } from "lucide-react";
import { UserRoundCheck } from "lucide-react";
import { ShieldCheck } from "lucide-react";
import { Calculator } from "lucide-react";
import { LockKeyhole } from "lucide-react";
import { Clock3 } from "lucide-react";
import { Building2 } from "lucide-react";
import { BadgeCheck } from "lucide-react";
import { FileCheckCorner } from "lucide-react";
import { ChevronDown } from "lucide-react";
import { ChevronLeft } from "lucide-react";
import { LoaderCircle } from "lucide-react";
const initialForm = {
  full_name: "",
  whatsapp: "",
  email: "",
  property_city: "",
  property_state: "",
  journey_type: "",
  property_purpose: "",
  property_type: "",
  property_condition: "",
  purchase_timeline: "",
  monthly_family_income: "",
  work_profile: "",
  has_fgts: "",
  combine_income: "",
  best_contact_time: "",
  consent_accepted: false,
  website: "",
  property_status: "",
  property_neighborhood: "",
  property_category: "",
  lgpd_timestamp: "",
};
const termOptions = [120, 180, 240, 300, 360, 420].filter(
  (term) => term <= financingSimulationConfig.maxTermMonths,
);
const faqs = [
  [
    "A simulação garante a aprovação do financiamento?",
    "Não. A simulação é uma referência inicial. A aprovação, valores, taxas e demais condições dependem da análise de crédito e das regras da instituição financeira.",
  ],
  [
    "Preciso já ter escolhido o imóvel?",
    "Não. Você pode descobrir sua capacidade de compra antes de escolher o imóvel ou solicitar a análise de um imóvel que já encontrou.",
  ],
  [
    "Posso usar o FGTS na entrada?",
    "Pode ser possível, desde que comprador, imóvel e operação atendam aos critérios vigentes. Nossa equipe orienta a verificação do seu caso.",
  ],
  [
    "Autônomo ou empresário pode financiar?",
    "Sim. A comprovação de renda varia conforme o perfil e pode envolver extratos, declarações, pró-labore e outros documentos.",
  ],
  [
    "Quanto tempo leva o processo?",
    "O prazo varia conforme instituição, perfil, documentação e imóvel. A organização correta dos documentos ajuda a tornar o processo mais fluido.",
  ],
  [
    "Vocês trabalham com quais bancos?",
    "A disponibilidade de instituições depende do perfil e das condições vigentes. As opções aplicáveis são apresentadas durante o atendimento.",
  ],
];
function SimpleFinancingLeadPage() {
  const [form, setForm] = reactExports.useState(initialForm);
  const [propertyValue, setPropertyValue] = reactExports.useState("450000");
  const [downPayment, setDownPayment] = reactExports.useState("100000");
  const [termMonths, setTermMonths] = reactExports.useState(360);
  const [formOpen, setFormOpen] = reactExports.useState(false);
  const [formStep, setFormStep] = reactExports.useState(0);
  const [mobileMenu, setMobileMenu] = reactExports.useState(false);
  const [scrolled, setScrolled] = reactExports.useState(false);
  const [errors, setErrors] = reactExports.useState({});
  const [submitting, setSubmitting] = reactExports.useState(false);
  const [serverError, setServerError] = reactExports.useState("");
  const [success, setSuccess] = reactExports.useState(null);
  const [submissionId] = reactExports.useState(() => createSubmissionId());
  const [simulationId] = reactExports.useState(() => createSubmissionId().replace("FI-", "SIM-"));
  const [simulatedAt, setSimulatedAt] = reactExports.useState("");
  const [formStartedAt, setFormStartedAt] = reactExports.useState("");
  const startedRef = reactExports.useRef(false);
  const formRef = reactExports.useRef(null);
  const property = Number(propertyValue || 0);
  const entry = Number(downPayment || 0);
  const financing = Math.max(property - entry, 0);
  const entryPercent = property > 0 ? (entry / property) * 100 : 0;
  const financingPercent = property > 0 ? (financing / property) * 100 : 0;
  const crmSimulation = reactExports.useMemo(
    () =>
      calculateFinancingSimulation({
        propertyValue: property,
        downPayment: entry,
        termMonths: termMonths || 0,
        annualEffectiveRatePercent: financingSimulationConfig.annualEffectiveRatePercent,
        amortizationSystem: "price",
        incomeCommitmentPercent: financingSimulationConfig.incomeCommitmentPercent,
        settingsUpdatedAt: financingSimulationConfig.settingsUpdatedAt,
        disclaimerVersion: financingSimulationConfig.disclaimerVersion,
        simulationId,
        simulatedAt: simulatedAt || void 0,
      }),
    [entry, property, simulatedAt, simulationId, termMonths],
  );
  const location =
    typeof window === "undefined"
      ? "sua região"
      : new URLSearchParams(window.location.search).get("local") || "sua região";
  const whatsappUrl = reactExports.useMemo(() => {
    const term = termMonths ? `${termMonths} meses` : "a definir";
    const message = `Olá! Gostaria de falar com um especialista sobre financiamento imobiliário. Simulei um imóvel de ${formatCurrency(property)}, entrada de ${formatCurrency(entry)}, valor a financiar de ${formatCurrency(financing)} e prazo ${term}.`;
    return FINANCING_WHATSAPP
      ? `https://wa.me/${FINANCING_WHATSAPP}?text=${encodeURIComponent(message)}`
      : "/credito";
  }, [entry, financing, property, termMonths]);
  function beginSimulation() {
    if (!startedRef.current) {
      startedRef.current = true;
    }
  }
  function openQualification() {
    beginSimulation();
    if (property <= 0 || entry < 0 || entry >= property) {
      setErrors({
        simulation: "Revise os valores: a entrada deve ser menor que o valor do imóvel.",
      });
      return;
    }
    const now = new Date().toISOString();
    setSimulatedAt(now);
    setFormStartedAt((current) => current || now);
    setFormOpen(true);
    setErrors({});
    requestAnimationFrame(() =>
      formRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      }),
    );
  }
  function update(key, value) {
    setForm((current) => ({
      ...current,
      [key]: value,
    }));
    setErrors((current) => ({
      ...current,
      [key]: "",
    }));
  }
  function buildPayload() {
    const effectiveTerm = termMonths || Math.min(360, financingSimulationConfig.maxTermMonths);
    return {
      full_name: form.full_name,
      whatsapp: form.whatsapp,
      email: form.email || null,
      journey_type: form.journey_type || "buying_power",
      property_selected: form.journey_type === "property_selected",
      purchase_timeline: form.purchase_timeline || "unknown",
      property_purpose: form.property_purpose || "housing",
      property_type: form.property_type || "residential",
      property_condition: form.property_condition || "undefined",
      property_status: form.property_status || null,
      property_neighborhood: form.property_neighborhood || null,
      property_category: form.property_category || null,
      property_value: property,
      down_payment: entry,
      financing_amount: financing,
      term_months: effectiveTerm,
      term_years: effectiveTerm / 12,
      amortization_system: "price",
      annual_reference_rate: crmSimulation.annualRate,
      monthly_reference_rate: crmSimulation.monthlyRate,
      estimated_payment: crmSimulation.estimatedPayment,
      estimated_first_payment: crmSimulation.estimatedFirstPayment,
      estimated_last_payment: crmSimulation.estimatedLastPayment,
      suggested_monthly_income: crmSimulation.suggestedIncome,
      estimated_income_commitment: null,
      simulation_settings_updated_at: financingSimulationConfig.settingsUpdatedAt,
      simulation_disclaimer_version: "financing-no-rate-v1",
      simulation_id: simulationId,
      simulated_at: simulatedAt || new Date().toISOString(),
      accepted_simulation: true,
      form_started_at: formStartedAt || new Date().toISOString(),
      property_city: form.property_city,
      property_state: form.property_state,
      has_fgts: form.has_fgts || "unknown",
      monthly_family_income: Number(form.monthly_family_income || 0),
      work_profile: form.work_profile || "other",
      combine_income: form.combine_income || "unknown",
      previous_simulation: "no",
      purchase_proposal_in_progress: form.journey_type === "property_selected" ? "yes" : "no",
      best_contact_time: form.best_contact_time || "anytime",
      consent_accepted: form.consent_accepted,
      consent_text_version: CONSENT_TEXT_VERSION,
      lgpd_timestamp: form.lgpd_timestamp || new Date().toISOString(),
      source: "meta_ads_financiamento_imobiliario",
      landing_page: window.location.origin + window.location.pathname,
      submission_id: submissionId,
      website: form.website,
      ...getAttribution(),
    };
  }
  async function submit(event) {
    event.preventDefault();
    if (submitting) return;
    const result = financingLeadSchema.safeParse(buildPayload());
    if (!result.success) {
      const next = {};
      result.error.issues.forEach((issue) => {
        next[String(issue.path[0] || "form")] = issue.message;
      });
      setErrors(next);
      const firstField = String(result.error.issues[0]?.path[0] || "form");
      const targetStep = formFieldSteps[firstField];
      if (targetStep) setFormStep(targetStep);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const target = document.querySelector(
            `[data-step-field="${firstField}"], [name="${firstField}"], [aria-invalid="true"]`,
          );
          target?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
          target?.focus({
            preventScroll: true,
          });
        });
      });
      return;
    }
    setSubmitting(true);
    setServerError("");
  }
  return (
    <main className="min-h-screen overflow-x-clip bg-[#f4f4f1] font-['Montserrat',Inter,sans-serif] text-[#111214]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "FinancialService",
            name: "Ferreira Costa Capital",
            url: "https://parceiros.ferreiracostacapital.com.br/financiamento",
            telephone: "+55 71 9180-0504",
            areaServed: "BR",
            serviceType: "Financiamento imobiliário",
          }),
        }}
      />

      <header
        className={cn(
          "fixed inset-x-0 top-0 z-50 border-b pt-[env(safe-area-inset-top)] transition",
          scrolled
            ? "border-white/10 bg-[#0c0d0f]/95 shadow-xl backdrop-blur"
            : "border-transparent bg-black/30",
        )}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:h-20 sm:px-5 lg:px-8">
          <a href="#inicio" aria-label="Ferreira Costa Capital">
            <BrandLogo variant="light" className="h-7 max-w-[148px] sm:h-8 sm:max-w-[168px]" />
          </a>
          <nav className="hidden items-center gap-7 text-sm font-medium text-white/80 lg:flex">
            <a href="#vantagens">Vantagens</a>
            <a href="#simulador">Simulador</a>
            <a href="#processo">Como funciona</a>
            <a href="#faq">Dúvidas</a>
          </nav>
          <Button
            asChild
            className="hidden bg-[#FDB733] font-bold text-black hover:bg-[#ffc95e] lg:flex"
          >
            <a href="#simulador">
              {"SIMULAR AGORA "}
              <ArrowRight className="ml-2 h-4 w-4" />
            </a>
          </Button>
          <button
            type="button"
            className="flex h-11 w-11 items-center justify-center text-white lg:hidden"
            aria-label="Abrir menu"
            aria-expanded={mobileMenu}
            onClick={() => setMobileMenu((v) => !v)}
          >
            {mobileMenu ? <X /> : <Menu />}
          </button>
        </div>
        {mobileMenu && (
          <nav className="border-t border-white/10 bg-[#0c0d0f] px-4 py-3 text-white lg:hidden">
            {[
              ["Vantagens", "#vantagens"],
              ["Simulador", "#simulador"],
              ["Como funciona", "#processo"],
              ["Dúvidas", "#faq"],
            ].map(([label, href]) => (
              <a
                href={href}
                onClick={() => setMobileMenu(false)}
                className="flex min-h-12 items-center border-b border-white/10 py-3 text-base"
                key={href}
              >
                {label}
              </a>
            ))}
          </nav>
        )}
      </header>
      <section
        id="inicio"
        className="relative flex min-h-[700px] items-center overflow-hidden bg-[#0c0d0f] pb-20 pt-24 text-white sm:min-h-[760px] sm:items-end sm:pb-0 sm:pt-28 lg:min-h-[820px]"
      >
        <img
          src="/images/partner-hero-premium.png"
          alt="Imóvel residencial de alto padrão"
          fetchPriority="high"
          className="absolute inset-0 h-full w-full max-w-full object-cover object-[62%_center] sm:object-center"
        />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(5,6,7,.96)_0%,rgba(5,6,7,.78)_48%,rgba(5,6,7,.28)_100%)]" />
        <div className="relative mx-auto grid min-w-0 w-full max-w-7xl gap-8 px-4 sm:gap-12 sm:px-5 sm:pb-16 lg:grid-cols-[minmax(0,1fr)_420px] lg:px-8 lg:pb-20">
          <div className="min-w-0 max-w-3xl self-center">
            <p className="mb-4 flex min-w-0 items-center gap-2 text-[11px] font-bold uppercase leading-5 text-[#FDB733] sm:mb-5 sm:text-xs">
              <span className="h-px w-9 bg-[#FDB733]" />
              {" Crédito imobiliário com assessoria especializada"}
            </p>
            <h1 className="max-w-3xl break-words text-[2rem] font-semibold leading-[1.1] sm:text-5xl lg:text-7xl">
              Seu imóvel começa com uma decisão bem orientada.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-white/78 sm:mt-6 sm:text-lg sm:leading-8">
              Simule o valor necessário e conte com especialistas para comparar possibilidades,
              organizar a documentação e acompanhar sua jornada até a liberação do crédito.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button
                asChild
                size="lg"
                className="min-h-14 w-full bg-[#FDB733] px-4 py-3 font-bold text-black sm:w-auto sm:px-7"
              >
                <a
                  href="#simulador"
                  className="whitespace-normal text-center text-sm leading-5 sm:whitespace-nowrap"
                >
                  {"SIMULE SEU FINANCIAMENTO "}
                  <ArrowRight className="ml-2 h-5 w-5" />
                </a>
              </Button>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-14 w-full items-center justify-center gap-2 border border-white/25 px-4 py-3 text-center text-sm font-semibold sm:w-auto sm:px-6 sm:text-base"
              >
                <MessageCircle className="h-5 w-5" />
                {" Falar com especialista"}
              </a>
            </div>
            <div className="mt-7 flex flex-wrap gap-x-5 gap-y-3 text-sm text-white/72 sm:mt-9 sm:gap-x-7">
              {["Sem compromisso", "Atendimento humano", "Dados protegidos"].map((item) => (
                <span className="flex items-center gap-2" key={item}>
                  <Check className="h-4 w-4 text-[#FDB733]" />
                  {item}
                </span>
              ))}
            </div>
          </div>
          <aside className="hidden self-end border-l-2 border-[#FDB733] bg-black/55 p-6 backdrop-blur-sm sm:block">
            <p className="text-xs font-bold uppercase text-[#FDB733]">
              {"Atendimento em "}
              {location}
            </p>
            <p className="mt-3 text-2xl font-semibold">Análise para o seu momento de compra.</p>
            <p className="mt-3 text-sm leading-6 text-white/70">
              Já escolheu o imóvel ou ainda está calculando sua capacidade? A simulação se adapta ao
              seu cenário.
            </p>
          </aside>
        </div>
      </section>
      <section id="vantagens" className="bg-white py-14 sm:py-20 lg:py-28">
        <SectionHeading
          eyebrow="Decida com mais clareza"
          title="Crédito imobiliário sem caminhar sozinho."
          text="Uma experiência desenhada para reduzir dúvidas e dar visibilidade às etapas mais importantes da compra."
        />
        <div className="mx-auto mt-9 grid max-w-7xl gap-4 px-4 sm:grid-cols-2 sm:px-5 lg:mt-12 lg:grid-cols-3 lg:gap-5 lg:px-8">
          {[
            [
              Handshake,
              "Alternativas para o seu perfil",
              "Analisamos seu cenário para apresentar caminhos aderentes ao imóvel, à entrada e à sua capacidade financeira.",
            ],
            [
              UserRoundCheck,
              "Especialista durante a jornada",
              "Você recebe orientação humana para organizar informações, documentos e próximos passos.",
            ],
            [
              ShieldCheck,
              "Processo claro e protegido",
              "Seus dados são tratados com segurança e as condições finais dependem da instituição financeira.",
            ],
          ].map(([Icon, title, text]) => {
            const I = Icon;
            return (
              <article className="min-w-0 border border-black/10 p-6 sm:p-7" key={String(title)}>
                <I className="h-7 w-7 text-[#c98200]" />
                <h3 className="mt-7 text-xl font-semibold">{String(title)}</h3>
                <p className="mt-3 text-sm leading-7 text-black/60">{String(text)}</p>
              </article>
            );
          })}
        </div>
      </section>
      <section
        id="simulador"
        className="scroll-mt-16 bg-[#111214] py-14 text-white sm:scroll-mt-20 sm:py-20 lg:py-28"
      >
        <div className="mx-auto grid min-w-0 max-w-7xl gap-9 px-4 sm:px-5 lg:grid-cols-[minmax(0,.82fr)_minmax(0,1.18fr)] lg:gap-12 lg:px-8">
          <div>
            <p className="text-xs font-bold uppercase text-[#FDB733]">Pré-simulação transparente</p>
            <h2 className="mt-4 text-3xl font-semibold sm:text-4xl">
              Qual valor você precisa financiar?
            </h2>
            <p className="mt-5 max-w-lg leading-7 text-white/65">
              Informe o imóvel, a entrada e o prazo para visualizar uma estimativa inicial com a
              mesma taxa de referência utilizada em nosso simulador interno.
            </p>
            <div className="mt-8 space-y-4 text-sm text-white/70">
              <InfoLine icon={<Calculator />} text="Parcela ilustrativa com taxa de referência" />
              <InfoLine icon={<LockKeyhole />} text="Dados usados somente para sua análise" />
              <InfoLine icon={<Clock3 />} text="Leva menos de dois minutos" />
            </div>
          </div>
          <div className="min-w-0 border border-white/12 bg-[#1a1b1e] p-4 sm:p-8">
            <div className="grid gap-5 sm:grid-cols-2">
              <CurrencyField
                label="Valor aproximado do imóvel"
                value={propertyValue}
                onChange={(v) => {
                  beginSimulation();
                  setPropertyValue(v);
                }}
              />
              <CurrencyField
                label="Valor disponível para entrada"
                value={downPayment}
                onChange={(v) => {
                  beginSimulation();
                  setDownPayment(v);
                }}
              />
            </div>
            <div className="mt-7">
              <p className="text-sm font-semibold">Prazo desejado</p>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {termOptions.map((term) => (
                  <button
                    type="button"
                    onClick={() => {
                      beginSimulation();
                      setTermMonths(term);
                    }}
                    className={cn(
                      "min-h-12 border px-1 text-sm font-semibold",
                      termMonths === term
                        ? "border-[#FDB733] bg-[#FDB733] text-black"
                        : "border-white/15 text-white/75",
                    )}
                    key={term}
                  >
                    {term}
                    {" meses"}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    beginSimulation();
                    setTermMonths(null);
                  }}
                  className={cn(
                    "min-h-12 border px-2 text-sm font-semibold sm:col-span-2",
                    termMonths === null
                      ? "border-[#FDB733] bg-[#FDB733] text-black"
                      : "border-white/15 text-white/75",
                  )}
                >
                  Ainda não sei
                </button>
              </div>
            </div>
            <div className="mt-8 border-t border-white/12 pt-7">
              <p className="text-xs uppercase text-white/65">Valor pretendido para financiamento</p>
              <p className="mt-2 text-3xl font-semibold text-[#FDB733] sm:text-4xl">
                {formatCurrency(financing)}
              </p>
              <div className="mt-5 grid grid-cols-1 gap-4 text-sm min-[360px]:grid-cols-2">
                <Metric label="Entrada" value={`${formatPercent(entryPercent)} do imóvel`} />
                <Metric
                  label="Financiamento"
                  value={`${formatPercent(financingPercent)} do imóvel`}
                />
              </div>
              <div className="mt-6 border border-[#FDB733]/35 bg-[#FDB733]/8 p-5">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                  <div>
                    <p className="text-xs uppercase text-white/50">Parcela mensal estimada</p>
                    <p className="mt-2 text-3xl font-semibold text-white">
                      {termMonths
                        ? formatCurrency(crmSimulation.estimatedPayment)
                        : "Defina o prazo"}
                    </p>
                  </div>
                  <p className="text-xs font-semibold text-[#FDB733]">
                    {formatPercent(financingSimulationConfig.annualEffectiveRatePercent)}
                    {" a.a. • Sistema Price"}
                  </p>
                </div>
                <p className="mt-4 text-xs leading-5 text-white/50">
                  Valor fictício e meramente ilustrativo, calculado com taxa de referência de{" "}
                  {formatPercent(financingSimulationConfig.annualEffectiveRatePercent)}
                  {
                    " ao ano. Não inclui seguros, tarifas, CET, indexadores ou custos da operação. A parcela, taxa e condições definitivas dependem da análise e aprovação da instituição financeira."
                  }
                </p>
              </div>
            </div>
            {errors.simulation && <p className="mt-4 text-sm text-red-300">{errors.simulation}</p>}
            <Button
              type="button"
              onClick={openQualification}
              className="mt-7 min-h-14 w-full whitespace-normal bg-[#FDB733] px-4 py-3 text-center text-sm font-bold leading-5 text-black sm:text-base"
            >
              {"CONTINUAR MINHA SIMULAÇÃO "}
              <ArrowRight className="ml-2 h-5 w-5" />
            </Button>
            <p className="mt-3 text-center text-xs leading-5 text-white/65">
              Esta etapa não consulta seu CPF. Os valores são estimativos e não representam proposta
              ou aprovação de crédito.
            </p>
          </div>
        </div>
      </section>
      {formOpen && (
        <GuidedQualification
          sectionRef={formRef}
          form={form}
          step={formStep}
          setStep={setFormStep}
          update={update}
          errors={errors}
          setErrors={setErrors}
          property={property}
          entry={entry}
          financing={financing}
          estimatedPayment={crmSimulation.estimatedPayment}
          termMonths={termMonths}
          submitting={submitting}
          serverError={serverError}
          success={success}
          whatsappUrl={whatsappUrl}
          onSubmit={submit}
          onClose={() => setFormOpen(false)}
          onWhatsApp={() => null}
        />
      )}
      <section id="processo" className="bg-[#ecece8] py-14 sm:py-20 lg:py-28">
        <SectionHeading
          eyebrow="Jornada acompanhada"
          title="Da simulação à chave na mão."
          text="Cada etapa tem uma função clara, e você sabe o que acontece a seguir."
        />
        <div className="mx-auto mt-9 grid max-w-7xl gap-px bg-black/10 px-4 sm:grid-cols-2 sm:px-5 lg:mt-12 lg:grid-cols-4 lg:px-8">
          {[
            ["01", "Simulação", "Você informa imóvel, entrada e prazo desejado."],
            ["02", "Análise do perfil", "Entendemos sua renda, momento e documentação."],
            ["03", "Estruturação", "Avaliamos possibilidades e orientamos a proposta."],
            ["04", "Acompanhamento", "Seguimos com você até contrato e liberação."],
          ].map(([number, title, text]) => (
            <article className="bg-[#ecece8] p-7" key={number}>
              <span className="text-sm font-bold text-[#875400]">{number}</span>
              <h3 className="mt-8 text-xl font-semibold">{title}</h3>
              <p className="mt-3 text-sm leading-7 text-black/60">{text}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="bg-white py-14 sm:py-20 lg:py-28">
        <div className="mx-auto grid min-w-0 max-w-7xl gap-9 px-4 sm:px-5 lg:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)] lg:gap-10 lg:px-8">
          <div>
            <p className="text-xs font-bold uppercase text-[#875400]">Para diferentes perfis</p>
            <h2 className="mt-4 text-3xl font-semibold sm:text-4xl">
              A renda pode ser comprovada de diferentes formas.
            </h2>
            <p className="mt-5 leading-7 text-black/60">
              O enquadramento e os documentos variam. Nossa equipe ajuda a organizar o cenário antes
              da análise.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              [Building2, "Assalariados"],
              [BadgeCheck, "Servidores públicos"],
              [FileCheckCorner, "Autônomos e profissionais liberais"],
              [Handshake, "Empresários e composição de renda"],
            ].map(([Icon, title]) => {
              const I = Icon;
              return (
                <article
                  className="flex min-h-28 items-center gap-4 border border-black/10 p-5"
                  key={String(title)}
                >
                  <I className="h-6 w-6 text-[#c98200]" />
                  <h3 className="font-semibold">{String(title)}</h3>
                </article>
              );
            })}
          </div>
        </div>
      </section>
      <section className="bg-[#111214] py-14 text-white sm:py-20">
        <div className="mx-auto grid min-w-0 max-w-7xl gap-9 px-4 sm:px-5 lg:grid-cols-2 lg:gap-10 lg:px-8">
          <div>
            <p className="text-xs font-bold uppercase text-[#FDB733]">Ferreira Costa Capital</p>
            <h2 className="mt-4 text-3xl font-semibold sm:text-4xl">
              Crédito exige critério, transparência e acompanhamento.
            </h2>
            <p className="mt-5 max-w-xl leading-7 text-white/60">
              Atuamos na estruturação e intermediação de soluções de crédito, conectando cada
              cliente às possibilidades adequadas ao seu perfil.
            </p>
          </div>
          <div className="border border-white/12 p-7">
            <p className="text-sm font-semibold">Instituições parceiras</p>
            <p className="mt-3 text-sm leading-6 text-white/55">
              As instituições disponíveis são apresentadas conforme o perfil e as condições vigentes
              da operação.
            </p>
            <div className="mt-6 flex min-h-20 items-center justify-center border border-dashed border-white/20 text-center text-xs uppercase text-white/35">
              Área configurável de marcas homologadas
            </div>
          </div>
        </div>
      </section>
      <section className="bg-[#FDB733] py-12 sm:py-14">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 sm:px-5 md:flex-row md:items-center lg:px-8">
          <div>
            <h2 className="text-2xl font-semibold sm:text-3xl">
              Descubra o seu próximo passo com segurança.
            </h2>
            <p className="mt-2 text-sm text-black/65">Faça uma pré-simulação sem compromisso.</p>
          </div>
          <Button
            asChild
            size="lg"
            className="min-h-12 w-full bg-black font-bold text-white md:w-auto"
          >
            <a href="#simulador" className="whitespace-normal text-center">
              {"SIMULAR FINANCIAMENTO "}
              <ArrowRight className="ml-2 h-5 w-5" />
            </a>
          </Button>
        </div>
      </section>
      <section id="faq" className="bg-white py-14 sm:py-20 lg:py-28">
        <div className="mx-auto max-w-4xl px-4 sm:px-5 lg:px-8">
          <SectionHeading
            eyebrow="Perguntas frequentes"
            title="Informação para decidir melhor."
            compact
          />
          <div className="mt-10 divide-y divide-black/10 border-y border-black/10">
            {faqs.map(([question, answer]) => (
              <details className="group py-5" key={question}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-5 font-semibold">
                  <span>{question}</span>
                  <ChevronDown className="h-5 w-5 transition group-open:rotate-180" />
                </summary>
                <p className="max-w-3xl pt-4 text-sm leading-7 text-black/60">{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <section className="bg-[#111214] py-14 text-center text-white sm:py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-5">
          <p className="text-xs font-bold uppercase text-[#FDB733]">Comece agora</p>
          <h2 className="mt-4 text-3xl font-semibold sm:text-5xl">
            Seu imóvel merece um plano bem estruturado.
          </h2>
          <p className="mt-5 leading-7 text-white/60">
            Simule, compartilhe seu momento e receba a orientação de um especialista.
          </p>
          <Button asChild size="lg" className="mt-8 h-14 bg-[#FDB733] px-8 font-bold text-black">
            <a href="#simulador">
              {"FAZER MINHA SIMULAÇÃO "}
              <ArrowRight className="ml-2 h-5 w-5" />
            </a>
          </Button>
        </div>
      </section>
      <footer className="bg-[#08090a] pb-28 pt-12 text-white/55 md:pb-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-5 lg:px-8">
          <div className="flex flex-col justify-between gap-8 border-b border-white/10 pb-9 md:flex-row">
            <BrandLogo variant="light" className="h-8" />
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <Link className="flex min-h-11 items-center" to="/privacidade">
                Política de Privacidade
              </Link>
              <a className="flex min-h-11 items-center" href="#faq">
                Perguntas frequentes
              </a>
              <a
                className="flex min-h-11 items-center"
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
              >
                WhatsApp
              </a>
            </div>
          </div>
          <p className="mt-7 max-w-5xl text-xs leading-6">
            {
              "A Ferreira Costa Capital atua como correspondente e intermediadora de soluções de crédito. A parcela exibida é fictícia e meramente ilustrativa, calculada com taxa anual de referência de "
            }
            {formatPercent(financingSimulationConfig.annualEffectiveRatePercent)}
            {
              " e sistema Price. Ela não representa promessa de aprovação. Taxas, seguros, custos, prazos e condições finais dependem da instituição financeira, do perfil e do imóvel."
            }
          </p>
          <p className="mt-4 text-xs">
            {"© "}
            {new Date().getFullYear()}
            {" Ferreira Costa Capital LTDA."}
          </p>
        </div>
      </footer>
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noreferrer"
        aria-label="Falar pelo WhatsApp"
        className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#22c55e] text-white shadow-2xl md:bottom-6 md:right-5"
      >
        <MessageCircle className="h-6 w-6" />
      </a>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#0c0d0f] px-3 pt-3 pb-[calc(.75rem+env(safe-area-inset-bottom))] md:hidden">
        <Button asChild className="h-12 w-full bg-[#FDB733] font-bold text-black">
          <a href="#simulador">
            {"SIMULAR AGORA "}
            <ArrowRight className="ml-2 h-4 w-4" />
          </a>
        </Button>
      </div>
    </main>
  );
}
function SectionHeading({ eyebrow, title, text, compact = false }) {
  return (
    <div className={cn("mx-auto px-4 sm:px-5 lg:px-8", compact ? "max-w-4xl px-0" : "max-w-7xl")}>
      <p className="text-xs font-bold uppercase text-[#875400]">{eyebrow}</p>
      <h2 className="mt-4 max-w-3xl text-3xl font-semibold leading-tight sm:text-4xl">{title}</h2>
      {text && <p className="mt-4 max-w-2xl leading-7 text-black/60">{text}</p>}
    </div>
  );
}
const guidedSteps = [
  "Introdução",
  "Nome",
  "WhatsApp",
  "E-mail",
  "Momento do imóvel",
  "Localização",
  "Tipo do imóvel",
  "Finalidade",
  "Prazo de compra",
  "Composição de renda",
  "Faixa de renda",
  "Revisão",
];
const formFieldSteps = {
  full_name: 1,
  whatsapp: 2,
  email: 3,
  property_status: 4,
  property_city: 5,
  property_state: 5,
  property_category: 6,
  property_type: 6,
  property_purpose: 7,
  purchase_timeline: 8,
  combine_income: 9,
  monthly_family_income: 10,
  consent_accepted: 11,
};
function GuidedQualification({
  sectionRef,
  form,
  step,
  setStep,
  update,
  errors,
  setErrors,
  property,
  entry,
  financing,
  estimatedPayment,
  termMonths,
  submitting,
  serverError,
  success,
  whatsappUrl,
  onSubmit,
  onClose,
  onWhatsApp,
}) {
  const lastStep = guidedSteps.length - 1;
  const progress = step === 0 ? 0 : (step / lastStep) * 100;
  const contentRef = reactExports.useRef(null);
  function showStepError(field, message) {
    setErrors({
      guided: message,
      [field]: message,
    });
    requestAnimationFrame(() => {
      const target = contentRef.current?.querySelector(`[data-step-field="${field}"]`);
      target?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      target?.focus({
        preventScroll: true,
      });
    });
  }
  function validateStep() {
    let message = "";
    let field = "guided";
    if (step === 1 && !/\S+\s+\S+/.test(form.full_name.trim())) {
      message = "Informe seu nome e sobrenome.";
      field = "full_name";
    }
    if (step === 2 && !/^(?:55)?[1-9]{2}9?\d{8}$/.test(onlyDigits$1(form.whatsapp))) {
      message = "Informe um WhatsApp válido com DDD.";
      field = "whatsapp";
    }
    if (step === 3 && form.email && !/^\S+@\S+\.\S+$/.test(form.email)) {
      message = "Informe um e-mail válido.";
      field = "email";
    }
    if (step === 4 && !form.property_status) {
      message = "Escolha uma das opções.";
      field = "property_status";
    }
    if (step === 5 && !form.property_city.trim()) {
      message = "Informe a cidade do imóvel.";
      field = "property_city";
    } else if (step === 5 && form.property_state.length !== 2) {
      message = "Selecione o estado do imóvel.";
      field = "property_state";
    }
    if (step === 6 && !form.property_category) {
      message = "Escolha o tipo de imóvel.";
      field = "property_category";
    }
    if (step === 7 && !form.property_purpose) {
      message = "Escolha a finalidade.";
      field = "property_purpose";
    }
    if (step === 8 && !form.purchase_timeline) {
      message = "Escolha o momento da compra.";
      field = "purchase_timeline";
    }
    if (step === 9 && !form.combine_income) {
      message = "Escolha uma das opções.";
      field = "combine_income";
    }
    if (step === 10 && !form.monthly_family_income) {
      message = "Escolha uma faixa de renda.";
      field = "monthly_family_income";
    }
    if (message) {
      showStepError(field, message);
      return false;
    }
    setErrors({});
    return true;
  }
  function next() {
    if (!validateStep()) return;
    const nextStep = Math.min(step + 1, lastStep);
    setStep(nextStep);
    if ([1, 3, 5, 8].includes(nextStep)) {
    }
  }
  function back() {
    if (step === 0) return onClose();
    setErrors({});
    setStep(Math.max(0, step - 1));
  }
  function select(key, value) {
    update(key, value);
    window.setTimeout(() => {
      setErrors({});
      setStep(Math.min(step + 1, lastStep));
    }, 180);
  }
  reactExports.useEffect(() => {
    const handler = (event) => {
      const target = event.target;
      const isFormControl = ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName);
      if (event.key === "Escape" || (event.key === "ArrowLeft" && !isFormControl)) {
        event.preventDefault();
        back();
      }
      if (
        (event.key === "Enter" || (event.key === "ArrowRight" && !isFormControl)) &&
        step < lastStep
      ) {
        if (event.key === "Enter" && target.tagName === "BUTTON") return;
        event.preventDefault();
        next();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });
  reactExports.useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);
  reactExports.useEffect(() => {
    contentRef.current?.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }, [step]);
  return (
    <section
      id="qualificacao"
      ref={sectionRef}
      className="fixed inset-0 z-[80] flex h-[100dvh] min-h-0 w-full flex-col overflow-hidden bg-[#f7f7f4]"
      aria-label="Formulário de financiamento imobiliário"
    >
      <div className="z-10 shrink-0 bg-[#111214] pt-[env(safe-area-inset-top)] text-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:h-16 sm:px-5">
          <BrandLogo variant="light" className="h-6 max-w-[140px] sm:h-7 sm:max-w-[155px]" />
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center"
            aria-label="Fechar formulário"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="h-1 bg-white/10">
          <div
            className="h-full bg-[#FDB733] transition-all duration-500"
            style={{
              width: `${progress}%`,
            }}
          />
        </div>
      </div>
      {success ? (
        <div className="flex min-h-0 flex-1 items-start justify-center overflow-y-auto px-4 py-8 sm:items-center sm:px-5 sm:py-12">
          <div className="w-full max-w-2xl text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#FDB733]">
              <Check className="h-7 w-7" />
            </div>
            <p className="mt-8 text-xs font-bold uppercase text-[#875400]">
              {"Protocolo "}
              {success.protocol}
            </p>
            <h2 className="mt-3 break-words text-3xl font-semibold sm:text-5xl">
              Simulação recebida!
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-black/60 sm:text-lg sm:leading-8">
              {"Obrigado, "}
              {form.full_name.split(" ")[0]}. Recebemos as informações iniciais da sua operação.
              Nossa equipe poderá analisar os dados e orientar os próximos passos.
            </p>
            <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
              <Button
                asChild
                className="min-h-14 w-full bg-[#111214] px-4 py-3 font-bold text-white sm:w-auto sm:px-7"
              >
                <a href={whatsappUrl} target="_blank" rel="noreferrer" onClick={onWhatsApp}>
                  <MessageCircle className="mr-2 h-5 w-5" />
                  {" CONTINUAR NO WHATSAPP"}
                </a>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                className="min-h-14 w-full border-black/25 bg-white px-4 py-3 font-bold text-[#111214] hover:border-black hover:bg-[#eeeeea] hover:text-black focus-visible:ring-[#FDB733] sm:w-auto sm:px-7"
              >
                VOLTAR PARA O SITE
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <form
          method="post"
          onSubmit={onSubmit}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <input
            tabIndex={-1}
            autoComplete="off"
            className="hidden"
            value={form.website}
            onChange={(e) => update("website", e.target.value)}
          />
          <div
            ref={contentRef}
            className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 animate-in fade-in slide-in-from-bottom-3 flex-col justify-start overflow-y-auto overscroll-contain px-4 py-7 duration-300 [scroll-padding-bottom:7rem] sm:justify-center sm:px-8 sm:py-10 motion-reduce:animate-none motion-reduce:transition-none"
            key={step}
          >
            {step === 0 && (
              <QuestionIntro
                onStart={() => {
                  setStep(1);
                }}
              />
            )}
            {step === 1 && (
              <QuestionText number={1} title="Qual seu nome?" hint="Como podemos chamar você?">
                <GuidedInput
                  autoFocus
                  aria-label="Nome completo"
                  aria-invalid={Boolean(errors.full_name)}
                  data-step-field="full_name"
                  value={form.full_name}
                  placeholder="Nome completo"
                  onChange={(v) => update("full_name", v)}
                />
              </QuestionText>
            )}
            {step === 2 && (
              <QuestionText
                number={2}
                title="Qual o melhor WhatsApp para falar com você?"
                hint="Usaremos este número somente para o atendimento da sua solicitação."
              >
                <GuidedInput
                  autoFocus
                  aria-label="WhatsApp com DDD"
                  aria-invalid={Boolean(errors.whatsapp)}
                  data-step-field="whatsapp"
                  value={formatPhone(form.whatsapp)}
                  placeholder="(71) 99999-9999"
                  type="tel"
                  inputMode="tel"
                  onChange={(v) => update("whatsapp", onlyDigits$1(v).slice(0, 11))}
                />
              </QuestionText>
            )}
            {step === 3 && (
              <QuestionText
                number={3}
                title="Qual seu melhor e-mail?"
                hint="Opcional, mas útil para enviarmos informações da operação."
              >
                <GuidedInput
                  autoFocus
                  aria-label="E-mail"
                  aria-invalid={Boolean(errors.email)}
                  data-step-field="email"
                  value={form.email}
                  placeholder="nome@email.com"
                  type="email"
                  inputMode="email"
                  onChange={(v) => update("email", v)}
                />
              </QuestionText>
            )}
            {step === 4 && (
              <QuestionText number={4} title="Você já encontrou o imóvel que pretende comprar?">
                <ChoiceGrid
                  field="property_status"
                  error={errors.property_status}
                  value={form.property_status}
                  onSelect={(value) => {
                    update(
                      "journey_type",
                      value === "selected" ? "property_selected" : "buying_power",
                    );
                    select("property_status", value);
                  }}
                  options={[
                    ["selected", "Sim, já escolhi o imóvel"],
                    ["choosing", "Estou escolhendo"],
                    ["researching", "Ainda estou pesquisando"],
                  ]}
                />
              </QuestionText>
            )}
            {step === 5 && (
              <QuestionText
                number={5}
                title={
                  form.property_status === "selected"
                    ? "Onde fica o imóvel?"
                    : "Em qual região pretende comprar?"
                }
                hint="Informe a localização principal. O bairro pode ser aproximado."
              >
                <div className="grid gap-4 sm:grid-cols-[1fr_1fr_120px]">
                  <GuidedInput
                    autoFocus
                    aria-label="Cidade do imóvel"
                    aria-invalid={Boolean(errors.property_city)}
                    data-step-field="property_city"
                    value={form.property_city}
                    placeholder="Cidade"
                    onChange={(v) => update("property_city", v)}
                  />
                  <GuidedInput
                    aria-label="Bairro do imóvel"
                    value={form.property_neighborhood}
                    placeholder="Bairro"
                    onChange={(v) => update("property_neighborhood", v)}
                  />
                  <select
                    aria-label="Estado do imóvel"
                    aria-invalid={Boolean(errors.property_state)}
                    data-step-field="property_state"
                    value={form.property_state}
                    onChange={(e) => update("property_state", e.target.value)}
                    className="h-14 border-0 border-b-2 border-black/20 bg-transparent text-lg outline-none focus:border-[#FDB733]"
                  >
                    <option value="">UF</option>
                    {states.map((state) => (
                      <option key={state}>{state}</option>
                    ))}
                  </select>
                </div>
              </QuestionText>
            )}
            {step === 6 && (
              <QuestionText number={6} title="Qual tipo de imóvel você pretende financiar?">
                <ChoiceGrid
                  field="property_category"
                  error={errors.property_category}
                  value={form.property_category}
                  onSelect={(value) => {
                    update("property_type", value === "commercial" ? "commercial" : "residential");
                    select("property_category", value);
                  }}
                  options={[
                    ["apartment", "Apartamento"],
                    ["house", "Casa"],
                    ["commercial", "Imóvel comercial"],
                    ["land_build", "Terreno + construção"],
                    ["other", "Outro"],
                  ]}
                />
              </QuestionText>
            )}
            {step === 7 && (
              <QuestionText number={7} title="Qual será a finalidade do imóvel?">
                <ChoiceGrid
                  field="property_purpose"
                  error={errors.property_purpose}
                  value={form.property_purpose}
                  onSelect={(value) => select("property_purpose", value)}
                  options={[
                    ["housing", "Moradia"],
                    ["investment", "Investimento"],
                    ["commercial_use", "Empresa / comercial"],
                  ]}
                />
              </QuestionText>
            )}
            {step === 8 && (
              <QuestionText number={8} title="Em quanto tempo você pretende realizar a compra?">
                <ChoiceGrid
                  field="purchase_timeline"
                  error={errors.purchase_timeline}
                  value={form.purchase_timeline}
                  onSelect={(value) => select("purchase_timeline", value)}
                  options={[
                    ["30_days", "O mais rápido possível"],
                    ["30_90_days", "1 a 3 meses"],
                    ["3_6_months", "3 a 6 meses"],
                    ["over_6_months", "6 a 12 meses"],
                    ["unknown", "Ainda estou pesquisando"],
                  ]}
                />
              </QuestionText>
            )}
            {step === 9 && (
              <QuestionText number={9} title="O financiamento será somente com sua renda?">
                <ChoiceGrid
                  field="combine_income"
                  error={errors.combine_income}
                  value={form.combine_income}
                  onSelect={(value) => select("combine_income", value)}
                  options={[
                    ["no", "Somente minha renda"],
                    ["yes", "Vou compor renda com outra pessoa"],
                    ["unknown", "Ainda não sei"],
                  ]}
                />
              </QuestionText>
            )}
            {step === 10 && (
              <QuestionText
                number={10}
                title="Em qual faixa está a renda mensal usada na operação?"
                hint="Não solicitamos CPF, senha, conta bancária ou score de crédito."
              >
                <ChoiceGrid
                  field="monthly_family_income"
                  error={errors.monthly_family_income}
                  value={form.monthly_family_income}
                  onSelect={(value) => select("monthly_family_income", value)}
                  options={guidedIncomeRanges}
                />
              </QuestionText>
            )}
            {step === 11 && (
              <QuestionText
                number={11}
                title="Revise sua simulação"
                hint="Confira os principais dados antes de enviar."
              >
                <div className="grid gap-px bg-black/10 sm:grid-cols-2">
                  <SummaryItem label="Valor do imóvel" value={formatCurrency(property)} />
                  <SummaryItem label="Entrada" value={formatCurrency(entry)} />
                  <SummaryItem label="Valor a financiar" value={formatCurrency(financing)} />
                  <SummaryItem
                    label="Localização"
                    value={[form.property_neighborhood, form.property_city, form.property_state]
                      .filter(Boolean)
                      .join(" - ")}
                  />
                  <SummaryItem
                    label="Prazo"
                    value={termMonths ? `${termMonths} meses` : "A definir"}
                  />
                  <SummaryItem
                    label="Parcela fictícia estimada"
                    value={termMonths ? formatCurrency(estimatedPayment) : "A definir"}
                  />
                  <SummaryItem
                    label="Entrada percentual"
                    value={formatPercent(property ? (entry / property) * 100 : 0)}
                  />
                </div>
                <label
                  data-step-field="consent_accepted"
                  tabIndex={-1}
                  aria-invalid={Boolean(errors.consent_accepted)}
                  className={cn(
                    "mt-6 flex cursor-pointer items-start gap-3 text-sm leading-6 text-black/65",
                    errors.consent_accepted &&
                      "outline outline-2 outline-offset-4 outline-red-500/70",
                  )}
                >
                  <Checkbox
                    checked={form.consent_accepted}
                    onCheckedChange={(value) => {
                      update("consent_accepted", value === true);
                      if (value === true) update("lgpd_timestamp", new Date().toISOString());
                    }}
                    className="mt-1"
                  />
                  <span>
                    Autorizo a Ferreira Costa Capital a utilizar meus dados para entrar em contato
                    sobre esta solicitação e estou de acordo com a{" "}
                    <Link to="/privacidade" target="_blank" className="font-semibold underline">
                      Política de Privacidade
                    </Link>
                    .
                  </span>
                </label>
                {errors.consent_accepted && (
                  <p className="mt-3 text-sm font-semibold text-red-600">
                    {errors.consent_accepted}
                  </p>
                )}
                {serverError && (
                  <p className="mt-4 border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                    {serverError}
                  </p>
                )}
              </QuestionText>
            )}
            {errors.guided && (
              <p className="mt-5 text-sm font-semibold text-red-600" role="alert">
                {errors.guided}
              </p>
            )}
          </div>
          {step > 0 && (
            <div className="z-10 shrink-0 border-t border-black/10 bg-[#f7f7f4]/95 px-4 pt-3 pb-[calc(.75rem+env(safe-area-inset-bottom))] backdrop-blur sm:px-5 sm:py-4">
              <div className="mx-auto flex max-w-3xl flex-col-reverse items-stretch justify-between gap-2 sm:flex-row sm:items-center sm:gap-3">
                <button
                  type="button"
                  onClick={back}
                  className="flex min-h-12 w-full items-center justify-center gap-2 px-2 text-sm font-semibold text-black/60 sm:w-auto sm:justify-start"
                >
                  <ChevronLeft className="h-5 w-5" />
                  {" Voltar"}
                </button>
                {step < lastStep ? (
                  <Button
                    type="button"
                    onClick={next}
                    className="min-h-12 w-full bg-[#111214] px-5 font-bold text-white sm:w-auto sm:px-6"
                  >
                    {"CONTINUAR "}
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="min-h-12 w-full whitespace-normal bg-[#FDB733] px-4 py-3 text-center text-sm font-bold leading-5 text-black sm:w-auto sm:px-6 sm:text-base"
                  >
                    {submitting ? (
                      <>
                        <LoaderCircle className="mr-2 h-5 w-5 animate-spin" />
                        {" ENVIANDO"}
                      </>
                    ) : (
                      <>
                        {"ENVIAR MINHA SIMULAÇÃO "}
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
function QuestionIntro({ onStart }) {
  return (
    <div className="text-center">
      <p className="text-xs font-bold uppercase text-[#875400]">Financiamento imobiliário</p>
      <h2 className="mx-auto mt-4 max-w-2xl break-words text-[1.875rem] font-semibold leading-tight sm:text-5xl">
        Vamos encontrar a melhor forma de estruturar sua operação?
      </h2>
      <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-black/60 sm:text-lg sm:leading-8">
        São algumas perguntas rápidas para entendermos melhor o financiamento que você procura.
      </p>
      <p className="mt-6 flex items-center justify-center gap-2 text-sm font-semibold text-black/55">
        <Clock3 className="h-4 w-4 text-[#875400]" />
        {" Menos de 2 minutos"}
      </p>
      <Button
        type="button"
        onClick={onStart}
        className="mt-8 min-h-14 w-full bg-[#FDB733] px-6 font-bold text-black sm:w-auto sm:px-8"
      >
        {"COMEÇAR "}
        <ArrowRight className="ml-2 h-5 w-5" />
      </Button>
    </div>
  );
}
function QuestionText({ number, title, hint, children }) {
  return (
    <div>
      <p className="text-xs font-bold uppercase text-[#875400]">
        {"Etapa "}
        {number}
        {" de 11"}
      </p>
      <h2 className="mt-3 break-words text-[1.75rem] font-semibold leading-tight sm:mt-4 md:text-5xl">
        {title}
      </h2>
      {hint && <p className="mt-4 max-w-2xl text-base leading-7 text-black/55">{hint}</p>}
      <div className="mt-7 sm:mt-9">{children}</div>
    </div>
  );
}
function GuidedInput({ value, placeholder, onChange, ...props }) {
  return (
    <input
      value={value}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      className="h-16 min-w-0 w-full border-0 border-b-2 border-black/20 bg-transparent px-1 text-base outline-none placeholder:text-black/35 focus:border-[#FDB733] aria-[invalid=true]:border-red-500 sm:text-2xl"
      {...props}
    />
  );
}
function ChoiceGrid({ value, options, onSelect, field, error }) {
  return (
    <div
      data-step-field={field}
      tabIndex={-1}
      aria-invalid={Boolean(error)}
      className={cn(
        "grid min-w-0 gap-3 sm:grid-cols-2",
        error && "outline outline-2 outline-offset-4 outline-red-500/70",
      )}
    >
      {options.map(([key, label], index) => (
        <button
          type="button"
          onClick={() => onSelect(key)}
          className={cn(
            "flex min-h-16 min-w-0 items-center gap-3 border bg-white px-4 py-4 text-left text-base font-semibold leading-6 transition sm:gap-4 sm:px-5",
            value === key
              ? "border-[#FDB733] bg-[#FDB733]/10 shadow-[inset_4px_0_0_#FDB733]"
              : "border-black/12 hover:border-black/35",
          )}
          key={key}
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center border border-black/15 bg-[#f4f4f1] text-xs">
            {String.fromCharCode(65 + index)}
          </span>
          <span className="min-w-0 break-words">{label}</span>
          {value === key && <Check className="ml-auto h-5 w-5 text-[#875400]" />}
        </button>
      ))}
    </div>
  );
}
function SummaryItem({ label, value }) {
  return (
    <div className="bg-white p-5">
      <p className="text-xs uppercase text-black/45">{label}</p>
      <p className="mt-2 font-semibold">{value || "Não informado"}</p>
    </div>
  );
}
function InfoLine({ icon, text }) {
  return (
    <p className={"flex items-center gap-3 [&_svg]:h-5 [&_svg]:w-5 [&_svg]:text-[#FDB733]"}>
      {icon}
      {text}
    </p>
  );
}
function Metric({ label, value }) {
  return (
    <div>
      <p className="text-xs text-white/65">{label}</p>
      <p className="mt-1 font-semibold">{value}</p>
    </div>
  );
}
function CurrencyField({ label, value, onChange }) {
  return (
    <label className="block min-w-0">
      <span className="text-sm font-semibold">{label}</span>
      <div className="mt-2 flex h-12 items-center border border-white/15 bg-white/5 px-4 focus-within:border-[#FDB733]">
        <span className="mr-2 text-white/65">R$</span>
        <input
          aria-label={label}
          value={formatNumber(Number(value || 0))}
          onChange={(e) => onChange(onlyDigits$1(e.target.value))}
          inputMode="numeric"
          className="min-w-0 w-full bg-transparent text-base font-semibold text-white outline-none sm:text-lg"
        />
      </div>
    </label>
  );
}
const states = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
];
const guidedIncomeRanges = [
  ["5000", "Até R$ 5.000"],
  ["10000", "R$ 5.001 a R$ 10.000"],
  ["20000", "R$ 10.001 a R$ 20.000"],
  ["30000", "R$ 20.001 a R$ 30.000"],
  ["50000", "R$ 30.001 a R$ 50.000"],
  ["100000", "R$ 50.001 a R$ 100.000"],
  ["100001", "Acima de R$ 100.000"],
  ["1", "Prefiro informar durante o atendimento"],
];
function formatCurrency(value) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  }).format(value || 0);
}
function formatNumber(value) {
  return new Intl.NumberFormat("pt-BR", {
    maximumFractionDigits: 0,
  }).format(value || 0);
}
function formatPercent(value) {
  return `${value.toLocaleString("pt-BR", {
    maximumFractionDigits: 1,
  })}%`;
}
function formatPhone(value) {
  const d = onlyDigits$1(value).slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
function getAttribution() {
  const url = new URL(window.location.href);
  const attribution = {};
  for (const name of ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"])
    attribution[name] = url.searchParams.get(name)?.slice(0, 160) ?? null;
  return attribution;
}
export { SimpleFinancingLeadPage };
