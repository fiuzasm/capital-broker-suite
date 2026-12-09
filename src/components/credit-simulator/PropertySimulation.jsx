import { Settings2, House } from "lucide-react";
import * as React from "react";
import { inputCls, Field, Section, Stat, CalcButton } from "./Fields.jsx";
import { formatBRL, formatInput, parseBRL, monthOptions, clamp } from "./format.js";
import {
  getProduct,
  getEffectiveGraceMax,
  getCurrentRateLabel,
  normalizeBlock,
} from "./products.js";
import { runProductSimulation as runSimulation } from "@/lib/legacy-credit/amortization";
import { toast } from "sonner";
import {
  Banknote,
  Calculator,
  CalendarDays,
  Clock,
  FileDown,
  Percent,
  Plus,
  ReceiptText,
  Trash2,
} from "lucide-react";
import { generateSimpleSimulationPdf } from "@/lib/legacy-credit/property-summary.js";
import { generateSimulationPdf } from "@/lib/legacy-credit/property-report.js";

function parseMonths(input, maxMonths) {
  const months = Number(input);
  return /^\d+$/.test(input) && months >= 1 && months <= maxMonths ? months : 0;
}

function SimpleSimulator({ defaults, graceMax, productKey }) {
  const activeProduct = getProduct(productKey);
  const effectiveGraceMax = getEffectiveGraceMax(activeProduct, graceMax);
  const [calcType, setCalcType] = React.useState(activeProduct.defaultCalcType);
  const [loanInput, setLoanInput] = React.useState(
    defaults?.creditAmount ? defaults.creditAmount.toLocaleString("pt-BR") : "400.000",
  );
  const [rateInput, setRateInput] = React.useState(activeProduct.rateInput);
  const [blocks, setBlocks] = React.useState(
    activeProduct.defaultBlocks.map((block) =>
      normalizeBlock(block, activeProduct, effectiveGraceMax),
    ),
  );
  const parsedLoan = React.useMemo(() => parseBRL(loanInput), [loanInput]);
  const parsedRate = React.useMemo(() => {
    const n = parseFloat(rateInput.replace(",", "."));
    return isNaN(n) ? 0 : n;
  }, [rateInput]);
  const currentRateLabel = React.useMemo(
    () => getCurrentRateLabel(activeProduct, parsedRate),
    [activeProduct, parsedRate],
  );
  const simulationBlocks = React.useMemo(
    () =>
      blocks.map((block) => ({
        ...block,
        months: parseMonths(block.months, activeProduct.maxMonths),
      })),
    [blocks, activeProduct.maxMonths],
  );
  const blockResults = React.useMemo(() => {
    if (!parsedLoan || !parsedRate) return [];
    return simulationBlocks.map((block) => {
      if (!block.months) return null;
      try {
        const result = runSimulation({
          calcType,
          loanValue: parsedLoan,
          emissionCostPct: 0,
          rateMonth: parsedRate,
          months: block.months,
          gracePeriodMonths: block.gracePeriod,
          seguroMipRate: 0.021,
          seguroDfi: 111,
          taxaAdm: 0,
        });
        const firstIdx = block.gracePeriod + 1;
        const first = result.rows[firstIdx]?.installment ?? 0;
        const last = result.rows[result.rows.length - 1]?.installment ?? 0;
        return {
          first,
          last,
        };
      } catch {
        return {
          first: 0,
          last: 0,
        };
      }
    });
  }, [simulationBlocks, parsedLoan, parsedRate, calcType]);
  const addBlock = () =>
    setBlocks((p) => [
      ...p,
      normalizeBlock(
        {
          months: activeProduct.defaultMonths,
          gracePeriod: 0,
        },
        activeProduct,
        effectiveGraceMax,
      ),
    ]);
  const removeBlock = (idx) => setBlocks((p) => p.filter((_, i) => i !== idx));
  const updateBlock = (idx, changes) =>
    setBlocks((current) =>
      current.map((block, i) => (i === idx ? { ...block, ...changes } : block)),
    );
  const handleGeneratePdf = async () => {
    if (
      !parsedLoan ||
      !parsedRate ||
      simulationBlocks.length === 0 ||
      simulationBlocks.some((block) => !block.months)
    ) {
      toast.error("Preencha os dados e adicione ao menos um bloco.");
      return;
    }
    await generateSimpleSimulationPdf({
      loanValue: parsedLoan,
      rateMonth: parsedRate,
      calcType,
      blocks: simulationBlocks,
      productName: activeProduct.name,
      rateLabel: currentRateLabel,
      correctionLabel: activeProduct.correctionLabel,
      omitGrace: activeProduct.key === "real_estate_financing",
    });
    toast.success("PDF gerado com sucesso!");
  };
  return (
    <div className="space-y-5">
      <Section icon={<Calculator size={16} className="text-gold-text" />} title="Tipo de Cálculo">
        <div className="grid grid-cols-2 gap-3">
          {["sac", "price"].map((t) => (
            <CalcButton active={calcType === t} onClick={() => setCalcType(t)} key={t}>
              {t === "sac" ? "SAC" : "Price"}
            </CalcButton>
          ))}
        </div>
      </Section>
      <Section icon={<Banknote size={16} className="text-gold-text" />} title="Dados do Empréstimo">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Valor do Crédito" icon={<Banknote size={11} className="text-gold-text" />}>
            <input
              type="text"
              value={loanInput}
              onChange={(e) => setLoanInput(formatInput(e.target.value))}
              placeholder="R$ 0,00"
              className={inputCls}
            />
          </Field>
          <Field
            label="Taxa usada no cálculo (% a.m.)"
            icon={<Percent size={11} className="text-gold-text" />}
          >
            <input
              type="text"
              value={rateInput}
              onChange={(e) => setRateInput(e.target.value)}
              placeholder="1,19"
              className={inputCls}
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              {"Padrão do produto: "}
              {activeProduct.rateLabel}
            </p>
          </Field>
        </div>
      </Section>
      <Section
        title="Cenários de Parcelas"
        action={
          <button
            onClick={addBlock}
            className="flex items-center gap-1.5 text-xs font-semibold text-gold-text hover:text-gold/80"
          >
            <Plus size={14} />
            {" Adicionar"}
          </button>
        }
      >
        <div className="space-y-3">
          {blocks.map((block, idx) => (
            <div
              className="flex flex-wrap items-end gap-3 p-3 rounded-lg bg-muted/40 border border-border"
              key={idx}
            >
              <div className="flex-1 min-w-[120px]">
                <label className="text-muted-foreground text-xs block mb-1">Qtd. Parcelas</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={block.months}
                  onChange={(e) => updateBlock(idx, { months: e.target.value })}
                  className={inputCls}
                />
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {"Máximo: "}
                  {activeProduct.maxMonths}
                  {" meses"}
                </p>
              </div>
              {effectiveGraceMax > 0 && (
                <div className="flex-1 min-w-[120px]">
                  <label className="text-muted-foreground text-xs block mb-1">Carência</label>
                  <select
                    value={block.gracePeriod}
                    onChange={(e) =>
                      updateBlock(idx, {
                        gracePeriod: clamp(Number(e.target.value), 0, effectiveGraceMax),
                      })
                    }
                    className={inputCls}
                  >
                    <option value={0}>Sem carência</option>
                    {monthOptions(effectiveGraceMax).map((m) => (
                      <option value={m} key={m}>
                        {m} {m === 1 ? "mês" : "meses"}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex-1 min-w-[120px]">
                <label className="text-muted-foreground text-xs block mb-1">Parcela Inicial</label>
                <div className="px-3 py-2 rounded-lg bg-background border border-border text-gold-text text-sm font-semibold">
                  {blockResults[idx] ? formatBRL(blockResults[idx].first) : "—"}
                </div>
              </div>
              <div className="flex-1 min-w-[120px]">
                <label className="text-muted-foreground text-xs block mb-1">Parcela Final</label>
                <div className="px-3 py-2 rounded-lg bg-background border border-border text-emerald-600 text-sm font-semibold">
                  {blockResults[idx] ? formatBRL(blockResults[idx].last) : "—"}
                </div>
              </div>
              <button
                onClick={() => removeBlock(idx)}
                disabled={blocks.length <= 1}
                className="p-2 rounded-lg text-muted-foreground hover:text-red-500 hover:bg-red-500/10 disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      </Section>
      <div className="flex justify-end">
        <button
          onClick={handleGeneratePdf}
          className="flex items-center gap-2 px-6 py-2.5 rounded-lg gradient-primary text-white text-sm font-semibold hover:brightness-110 shadow-elegant"
        >
          <FileDown size={16} />
          {" Gerar PDF Simples"}
        </button>
      </div>
    </div>
  );
}
function FullSimulator({ defaults, graceMax, productKey }) {
  const activeProduct = getProduct(productKey);
  const effectiveGraceMax = getEffectiveGraceMax(activeProduct, graceMax);
  const [calcType, setCalcType] = React.useState(activeProduct.defaultCalcType);
  const [gracePeriod, setGracePeriod] = React.useState(0);
  const [loanInput, setLoanInput] = React.useState(
    defaults?.creditAmount ? defaults.creditAmount.toLocaleString("pt-BR") : "2.000.000",
  );
  const [propertyInput, setPropertyInput] = React.useState(
    defaults?.propertyValue ? defaults.propertyValue.toLocaleString("pt-BR") : "",
  );
  const [rateInput, setRateInput] = React.useState(activeProduct.rateInput);
  const [monthsInput, setMonthsInput] = React.useState(String(activeProduct.defaultMonths));
  const [emissionPct, setEmissionPct] = React.useState("5,00");
  const parsedLoan = React.useMemo(() => parseBRL(loanInput), [loanInput]);
  const parsedProperty = React.useMemo(() => parseBRL(propertyInput), [propertyInput]);
  const parsedRate = React.useMemo(() => {
    const n = parseFloat(rateInput.replace(",", "."));
    return isNaN(n) ? 0 : n;
  }, [rateInput]);
  const currentRateLabel = React.useMemo(
    () => getCurrentRateLabel(activeProduct, parsedRate),
    [activeProduct, parsedRate],
  );
  const parsedEmission = React.useMemo(() => {
    const n = parseFloat(emissionPct.replace(",", "."));
    return isNaN(n) ? 0 : n;
  }, [emissionPct]);
  const months = parseMonths(monthsInput, activeProduct.maxMonths);
  const ltvPercent = React.useMemo(() => {
    if (!parsedLoan || !parsedProperty) return null;
    return (parsedLoan / parsedProperty) * 100;
  }, [parsedLoan, parsedProperty]);
  const exceedsLtv = Boolean(
    activeProduct.maxLtv && ltvPercent !== null && ltvPercent > activeProduct.maxLtv,
  );
  const result = React.useMemo(() => {
    if (!parsedLoan || !months || !parsedRate) return null;
    return runSimulation({
      calcType,
      loanValue: parsedLoan,
      emissionCostPct: parsedEmission,
      rateMonth: parsedRate,
      months,
      gracePeriodMonths: gracePeriod,
      seguroMipRate: 0.021,
      seguroDfi: 148,
      taxaAdm: 0,
    });
  }, [calcType, parsedLoan, parsedEmission, parsedRate, months, gracePeriod]);
  const handleGeneratePdf = async () => {
    if (!result) {
      toast.error("Preencha os dados da simulação.");
      return;
    }
    if (exceedsLtv) {
      toast.error(`Este produto permite até ${activeProduct.maxLtv}% do valor do imóvel.`);
      return;
    }
    await generateSimulationPdf(result, {
      productName: activeProduct.name,
      rateLabel: currentRateLabel,
      correctionLabel: activeProduct.correctionLabel,
    });
    toast.success("PDF gerado com sucesso!");
  };
  return (
    <div className="space-y-5">
      <Section icon={<ReceiptText size={16} className="text-gold-text" />} title="Tipo de Cálculo">
        <div className="grid grid-cols-2 gap-3">
          {["sac", "price"].map((t) => (
            <CalcButton active={calcType === t} onClick={() => setCalcType(t)} key={t}>
              {t === "sac" ? "SAC" : "Price"}
            </CalcButton>
          ))}
        </div>
      </Section>
      <Section
        icon={<Settings2 size={16} className="text-gold-text" />}
        title="Dados do Empréstimo"
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
          <Field label="Valor Imóvel" icon={<House size={11} className="text-gold-text" />}>
            <input
              type="text"
              value={propertyInput}
              onChange={(e) => setPropertyInput(formatInput(e.target.value))}
              placeholder="R$ 0,00"
              className={inputCls}
            />
            {activeProduct.maxLtv && parsedProperty > 0 && (
              <p
                className={`mt-1 text-[11px] ${exceedsLtv ? "text-red-500" : "text-muted-foreground"}`}
              >
                {"Limite "}
                {activeProduct.maxLtv}%: {formatBRL((parsedProperty * activeProduct.maxLtv) / 100)}
              </p>
            )}
          </Field>
          <Field label="Valor Crédito" icon={<Banknote size={11} className="text-gold-text" />}>
            <input
              type="text"
              value={loanInput}
              onChange={(e) => setLoanInput(formatInput(e.target.value))}
              placeholder="R$ 0,00"
              className={inputCls}
            />
            {activeProduct.maxLtv && ltvPercent !== null && (
              <p
                className={`mt-1 text-[11px] ${exceedsLtv ? "text-red-500" : "text-muted-foreground"}`}
              >
                {"LTV atual: "}
                {ltvPercent.toFixed(2).replace(".", ",")}%
              </p>
            )}
          </Field>
          <Field
            label="Taxa usada no cálculo (% a.m.)"
            icon={<Percent size={11} className="text-gold-text" />}
          >
            <input
              type="text"
              value={rateInput}
              onChange={(e) => setRateInput(e.target.value)}
              placeholder="1,19"
              className={inputCls}
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              {"Padrão do produto: "}
              {activeProduct.rateLabel}
            </p>
          </Field>
          <Field label="Qtd. Parcelas" icon={<CalendarDays size={11} className="text-gold-text" />}>
            <input
              type="text"
              inputMode="numeric"
              value={monthsInput}
              onChange={(e) => setMonthsInput(e.target.value)}
              className={inputCls}
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              {"Máximo: "}
              {activeProduct.maxMonths}
              {" meses"}
            </p>
          </Field>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Carência" icon={<Clock size={11} className="text-gold-text" />}>
            <select
              value={gracePeriod}
              onChange={(e) => setGracePeriod(parseInt(e.target.value))}
              className={inputCls}
            >
              <option value={0}>Sem carência</option>
              {monthOptions(effectiveGraceMax).map((m) => (
                <option value={m} key={m}>
                  {m} {m === 1 ? "mês" : "meses"}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Custo Emissão %" icon={<Percent size={11} className="text-gold-text" />}>
            <input
              type="text"
              value={emissionPct}
              onChange={(e) => setEmissionPct(e.target.value)}
              placeholder="5,00"
              className={inputCls}
            />
          </Field>
        </div>
      </Section>
      {result && (
        <div className="bg-card border border-border rounded-xl p-5 shadow-card">
          <div className="flex items-center gap-3 flex-wrap mb-4">
            <span className="text-gold-text text-xs font-bold bg-gold/10 px-2.5 py-1 rounded-full">
              {currentRateLabel}
            </span>
            <span className="text-muted-foreground text-xs">{activeProduct.name}</span>
            <span className="text-muted-foreground text-xs">
              {"• "}
              {activeProduct.correctionLabel}
            </span>
            <span className="text-muted-foreground text-xs">
              {"• "}
              {calcType === "price" ? "Price" : "SAC"}
            </span>
            <span className="text-muted-foreground text-xs">
              {"• "}
              {months}
              {" meses"}
            </span>
            <span className="text-muted-foreground text-xs">
              {"• CET: "}
              {result.cet}% a.m.
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
            <Stat label="Valor Empréstimo" value={formatBRL(parsedLoan)} />
            <Stat label="Valor Líquido" value={formatBRL(result.netValue)} accent />
            <Stat
              label="1ª Parcela"
              value={
                result.rows.length > 1
                  ? formatBRL(result.rows[gracePeriod + 1]?.installment ?? 0)
                  : "—"
              }
              green
            />
            <Stat
              label="Última Parcela"
              value={
                result.rows.length > 1
                  ? formatBRL(result.rows[result.rows.length - 1].installment)
                  : "—"
              }
              green
            />
          </div>
          <div className="overflow-auto rounded-lg border border-border max-h-[300px]">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-primary text-white">
                <tr>
                  {["#", "Saldo", "Amortização", "Juros", "MIP", "DFI", "Parcela"].map((h) => (
                    <th className="px-2 py-2 text-left font-semibold" key={h}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.slice(0, 50).map((r, i) => (
                  <tr className={i % 2 === 0 ? "bg-muted/30" : ""} key={i}>
                    <td className="px-2 py-1.5">{r.n}</td>
                    <td className="px-2 py-1.5">{formatBRL(r.balance)}</td>
                    <td className="px-2 py-1.5">{formatBRL(r.amortization)}</td>
                    <td className="px-2 py-1.5">{formatBRL(r.interest)}</td>
                    <td className="px-2 py-1.5">{formatBRL(r.seguroMip)}</td>
                    <td className="px-2 py-1.5">{formatBRL(r.seguroDfi)}</td>
                    <td className="px-2 py-1.5 font-semibold">{formatBRL(r.installment)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {result.rows.length > 50 && (
              <div className="text-center text-xs text-muted-foreground py-2 bg-muted/20">
                {"Mostrando 50 de "}
                {result.rows.length}
                {" parcelas — baixe o PDF para ver tudo"}
              </div>
            )}
          </div>
        </div>
      )}
      <div className="flex justify-end">
        <button
          onClick={handleGeneratePdf}
          disabled={!result}
          className="flex items-center gap-2 px-6 py-2.5 rounded-lg gradient-primary text-white text-sm font-semibold hover:brightness-110 shadow-elegant disabled:opacity-50"
        >
          <FileDown size={16} />
          {" Gerar PDF Completo"}
        </button>
      </div>
    </div>
  );
}
export { SimpleSimulator, FullSimulator };
