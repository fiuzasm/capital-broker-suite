import { useState, useMemo, useEffect } from "react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  FileDown, Plus, Trash2, Banknote, Percent, Calculator,
  Home, CalendarDays, Clock, Settings2, ReceiptText,
} from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { runSimulation, type CalcType } from "@/lib/amortization";
import { generateSimulationPdf } from "@/lib/generateSimulationPdf";
import { generateSimpleSimulationPdf, type SimpleBlock } from "@/lib/generateSimpleSimulationPdf";

const formatBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const formatInput = (raw: string) => {
  const digits = raw.replace(/\D/g, "");
  if (digits === "") return "";
  return parseInt(digits, 10).toLocaleString("pt-BR");
};
const parseBRL = (raw: string) => {
  const digits = raw.replace(/\D/g, "");
  return digits === "" ? 0 : parseInt(digits, 10);
};

type Props = {
  defaults?: {
    propertyValue?: number;
    creditAmount?: number;
    monthlyIncome?: number;
    propertyType?: string | null;
    clientType?: string | null;
    clientName?: string;
  };
  brokerInfo?: { fullName?: string; email?: string; phone?: string };
};

export function SimulatorForm({ defaults }: Props) {
  return (
    <Tabs defaultValue="simple" className="w-full">
      <TabsList className="mb-4">
        <TabsTrigger value="simple"><Calculator className="h-4 w-4 mr-2" />Simulação Simples</TabsTrigger>
        <TabsTrigger value="full"><ReceiptText className="h-4 w-4 mr-2" />Simulação Completa</TabsTrigger>
      </TabsList>
      <TabsContent value="simple"><SimpleSimulator defaults={defaults} /></TabsContent>
      <TabsContent value="full"><FullSimulator defaults={defaults} /></TabsContent>
    </Tabs>
  );
}

/* =================== SIMPLE =================== */

function SimpleSimulator({ defaults }: { defaults?: Props["defaults"] }) {
  const [calcType, setCalcType] = useState<CalcType>("price");
  const [loanInput, setLoanInput] = useState(
    defaults?.creditAmount ? defaults.creditAmount.toLocaleString("pt-BR") : "400.000"
  );
  const [rateInput, setRateInput] = useState("1,19");
  const [blocks, setBlocks] = useState<SimpleBlock[]>([
    { months: 120, gracePeriod: 0 },
    { months: 180, gracePeriod: 0 },
    { months: 240, gracePeriod: 0 },
  ]);

  const parsedLoan = useMemo(() => parseBRL(loanInput), [loanInput]);
  const parsedRate = useMemo(() => {
    const n = parseFloat(rateInput.replace(",", "."));
    return isNaN(n) ? 0 : n;
  }, [rateInput]);

  const blockResults = useMemo(() => {
    if (!parsedLoan || !parsedRate) return [];
    return blocks.map((block) => {
      try {
        const result = runSimulation({
          calcType, loanValue: parsedLoan, emissionCostPct: 0,
          rateMonth: parsedRate, months: block.months,
          gracePeriodMonths: block.gracePeriod,
          seguroMipRate: 0.021, seguroDfi: 111, taxaAdm: 0,
        });
        const firstIdx = block.gracePeriod + 1;
        const first = result.rows[firstIdx]?.installment ?? 0;
        const last = result.rows[result.rows.length - 1]?.installment ?? 0;
        return { first, last };
      } catch { return { first: 0, last: 0 }; }
    });
  }, [blocks, parsedLoan, parsedRate, calcType]);

  const addBlock = () => setBlocks((p) => [...p, { months: 180, gracePeriod: 0 }]);
  const removeBlock = (idx: number) => setBlocks((p) => p.filter((_, i) => i !== idx));
  const updateBlock = (idx: number, field: keyof SimpleBlock, value: number) =>
    setBlocks((p) => p.map((b, i) => (i === idx ? { ...b, [field]: value } : b)));

  const handleGeneratePdf = async () => {
    if (!parsedLoan || !parsedRate || blocks.length === 0) {
      toast.error("Preencha os dados e adicione ao menos um bloco.");
      return;
    }
    await generateSimpleSimulationPdf({ loanValue: parsedLoan, rateMonth: parsedRate, calcType, blocks });
    toast.success("PDF gerado com sucesso!");
  };

  return (
    <div className="space-y-5">
      <Section icon={<Calculator size={16} className="text-gold" />} title="Tipo de Cálculo">
        <div className="grid grid-cols-2 gap-3">
          {(["sac", "price"] as const).map((t) => (
            <CalcButton key={t} active={calcType === t} onClick={() => setCalcType(t)}>
              {t === "sac" ? "SAC" : "Price"}
            </CalcButton>
          ))}
        </div>
      </Section>

      <Section icon={<Banknote size={16} className="text-gold" />} title="Dados do Empréstimo">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Valor do Crédito" icon={<Banknote size={11} className="text-gold" />}>
            <input type="text" value={loanInput} onChange={(e) => setLoanInput(formatInput(e.target.value))}
              placeholder="R$ 0,00" className={inputCls} />
          </Field>
          <Field label="Taxa Juros (% a.m.)" icon={<Percent size={11} className="text-gold" />}>
            <input type="text" value={rateInput} onChange={(e) => setRateInput(e.target.value)}
              placeholder="1,19" className={inputCls} />
          </Field>
        </div>
      </Section>

      <Section
        title="Cenários de Parcelas"
        action={
          <button onClick={addBlock} className="flex items-center gap-1.5 text-xs font-semibold text-gold hover:text-gold/80">
            <Plus size={14} /> Adicionar
          </button>
        }
      >
        <div className="space-y-3">
          {blocks.map((block, idx) => (
            <div key={idx} className="flex flex-wrap items-end gap-3 p-3 rounded-lg bg-muted/40 border border-border">
              <div className="flex-1 min-w-[120px]">
                <label className="text-muted-foreground text-xs block mb-1">Qtd. Parcelas</label>
                <input type="text" value={block.months}
                  onChange={(e) => {
                    const v = parseInt(e.target.value.replace(/\D/g, ""), 10);
                    updateBlock(idx, "months", isNaN(v) ? 0 : v);
                  }}
                  className={inputCls} />
              </div>
              <div className="flex-1 min-w-[120px]">
                <label className="text-muted-foreground text-xs block mb-1">Carência</label>
                <select value={block.gracePeriod}
                  onChange={(e) => updateBlock(idx, "gracePeriod", parseInt(e.target.value))}
                  className={inputCls}>
                  <option value={0}>Sem carência</option>
                  {[1, 2, 3, 4, 5, 6].map((m) => <option key={m} value={m}>{m} {m === 1 ? "mês" : "meses"}</option>)}
                </select>
              </div>
              <div className="flex-1 min-w-[120px]">
                <label className="text-muted-foreground text-xs block mb-1">Parcela Inicial</label>
                <div className="px-3 py-2 rounded-lg bg-background border border-border text-gold text-sm font-semibold">
                  {blockResults[idx] ? formatBRL(blockResults[idx].first) : "—"}
                </div>
              </div>
              <div className="flex-1 min-w-[120px]">
                <label className="text-muted-foreground text-xs block mb-1">Parcela Final</label>
                <div className="px-3 py-2 rounded-lg bg-background border border-border text-emerald-600 text-sm font-semibold">
                  {blockResults[idx] ? formatBRL(blockResults[idx].last) : "—"}
                </div>
              </div>
              <button onClick={() => removeBlock(idx)} disabled={blocks.length <= 1}
                className="p-2 rounded-lg text-muted-foreground hover:text-red-500 hover:bg-red-500/10 disabled:opacity-30 disabled:cursor-not-allowed">
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      </Section>

      <div className="flex justify-end">
        <button onClick={handleGeneratePdf}
          className="flex items-center gap-2 px-6 py-2.5 rounded-lg gradient-primary text-white text-sm font-semibold hover:brightness-110 shadow-elegant">
          <FileDown size={16} /> Gerar PDF Simples
        </button>
      </div>
    </div>
  );
}

/* =================== FULL =================== */

function FullSimulator({ defaults }: { defaults?: Props["defaults"] }) {
  const [calcType, setCalcType] = useState<CalcType>("sac");
  const [gracePeriod, setGracePeriod] = useState(0);
  const [loanInput, setLoanInput] = useState(
    defaults?.creditAmount ? defaults.creditAmount.toLocaleString("pt-BR") : "2.000.000"
  );
  const [propertyInput, setPropertyInput] = useState(
    defaults?.propertyValue ? defaults.propertyValue.toLocaleString("pt-BR") : ""
  );
  const [rateInput, setRateInput] = useState("1,19");
  const [monthsInput, setMonthsInput] = useState("180");
  const [emissionPct, setEmissionPct] = useState("5,00");

  const parsedLoan = useMemo(() => parseBRL(loanInput), [loanInput]);
  const parsedRate = useMemo(() => {
    const n = parseFloat(rateInput.replace(",", "."));
    return isNaN(n) ? 0 : n;
  }, [rateInput]);
  const parsedEmission = useMemo(() => {
    const n = parseFloat(emissionPct.replace(",", "."));
    return isNaN(n) ? 0 : n;
  }, [emissionPct]);
  const months = useMemo(() => {
    const n = parseInt(monthsInput, 10);
    return isNaN(n) || n < 1 ? 0 : n;
  }, [monthsInput]);

  const result = useMemo(() => {
    if (!parsedLoan || !months || !parsedRate) return null;
    return runSimulation({
      calcType, loanValue: parsedLoan, emissionCostPct: parsedEmission,
      rateMonth: parsedRate, months, gracePeriodMonths: gracePeriod,
      seguroMipRate: 0.021, seguroDfi: 148, taxaAdm: 0,
    });
  }, [calcType, parsedLoan, parsedEmission, parsedRate, months, gracePeriod]);

  const handleGeneratePdf = async () => {
    if (!result) { toast.error("Preencha os dados da simulação."); return; }
    await generateSimulationPdf(result);
    toast.success("PDF gerado com sucesso!");
  };

  return (
    <div className="space-y-5">
      <Section icon={<ReceiptText size={16} className="text-gold" />} title="Tipo de Cálculo">
        <div className="grid grid-cols-2 gap-3">
          {(["sac", "price"] as const).map((t) => (
            <CalcButton key={t} active={calcType === t} onClick={() => setCalcType(t)}>
              {t === "sac" ? "SAC" : "Price"}
            </CalcButton>
          ))}
        </div>
      </Section>

      <Section icon={<Settings2 size={16} className="text-gold" />} title="Dados do Empréstimo">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
          <Field label="Valor Imóvel" icon={<Home size={11} className="text-gold" />}>
            <input type="text" value={propertyInput} onChange={(e) => setPropertyInput(formatInput(e.target.value))}
              placeholder="R$ 0,00" className={inputCls} />
          </Field>
          <Field label="Valor Crédito" icon={<Banknote size={11} className="text-gold" />}>
            <input type="text" value={loanInput} onChange={(e) => setLoanInput(formatInput(e.target.value))}
              placeholder="R$ 0,00" className={inputCls} />
          </Field>
          <Field label="Taxa Juros (% a.m.)" icon={<Percent size={11} className="text-gold" />}>
            <input type="text" value={rateInput} onChange={(e) => setRateInput(e.target.value)}
              placeholder="1,19" className={inputCls} />
          </Field>
          <Field label="Qtd. Parcelas" icon={<CalendarDays size={11} className="text-gold" />}>
            <input type="text" value={monthsInput}
              onChange={(e) => setMonthsInput(e.target.value.replace(/\D/g, ""))}
              placeholder="180" className={inputCls} />
          </Field>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Carência" icon={<Clock size={11} className="text-gold" />}>
            <select value={gracePeriod} onChange={(e) => setGracePeriod(parseInt(e.target.value))} className={inputCls}>
              <option value={0}>Sem carência</option>
              {[1, 2, 3].map((m) => <option key={m} value={m}>{m} {m === 1 ? "mês" : "meses"}</option>)}
            </select>
          </Field>
          <Field label="Custo Emissão %" icon={<Percent size={11} className="text-gold" />}>
            <input type="text" value={emissionPct} onChange={(e) => setEmissionPct(e.target.value)}
              placeholder="5,00" className={inputCls} />
          </Field>
        </div>
      </Section>

      {result && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
          className="bg-card border border-border rounded-xl p-5 shadow-card">
          <div className="flex items-center gap-3 flex-wrap mb-4">
            <span className="text-gold text-xs font-bold bg-gold/10 px-2.5 py-1 rounded-full">{result.annualRate}% a.a</span>
            <span className="text-muted-foreground text-xs">{rateInput}% a.m. + IPCA</span>
            <span className="text-muted-foreground text-xs">• {calcType === "price" ? "Price" : "SAC"}</span>
            <span className="text-muted-foreground text-xs">• {months} meses</span>
            <span className="text-muted-foreground text-xs">• CET: {result.cet}% a.m.</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
            <Stat label="Valor Empréstimo" value={formatBRL(parsedLoan)} />
            <Stat label="Valor Líquido" value={formatBRL(result.netValue)} accent />
            <Stat label="1ª Parcela" value={result.rows.length > 1 ? formatBRL(result.rows[gracePeriod + 1]?.installment ?? 0) : "—"} green />
            <Stat label="Última Parcela" value={result.rows.length > 1 ? formatBRL(result.rows[result.rows.length - 1].installment) : "—"} green />
          </div>

          {/* Preview tabela */}
          <div className="overflow-auto rounded-lg border border-border max-h-[300px]">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-primary text-white">
                <tr>
                  {["#", "Saldo", "Amortização", "Juros", "MIP", "DFI", "Parcela"].map((h) => (
                    <th key={h} className="px-2 py-2 text-left font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.slice(0, 50).map((r, i) => (
                  <tr key={i} className={i % 2 === 0 ? "bg-muted/30" : ""}>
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
                Mostrando 50 de {result.rows.length} parcelas — baixe o PDF para ver tudo
              </div>
            )}
          </div>
        </motion.div>
      )}

      <div className="flex justify-end">
        <button onClick={handleGeneratePdf} disabled={!result}
          className="flex items-center gap-2 px-6 py-2.5 rounded-lg gradient-primary text-white text-sm font-semibold hover:brightness-110 shadow-elegant disabled:opacity-50">
          <FileDown size={16} /> Gerar PDF Completo
        </button>
      </div>
    </div>
  );
}

/* =================== UI helpers =================== */

const inputCls = "w-full px-3 py-2 rounded-lg bg-background border border-border text-foreground text-sm outline-none focus:border-gold/60 transition-all placeholder:text-muted-foreground";

function Section({ icon, title, action, children }: { icon?: React.ReactNode; title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
      className="bg-card border border-border rounded-xl p-5 shadow-card">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-foreground text-sm font-semibold flex items-center gap-2">
          {icon} {title}
        </h2>
        {action}
      </div>
      {children}
    </motion.div>
  );
}

function Field({ label, icon, children }: { label: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-muted-foreground text-xs uppercase tracking-wider block mb-1.5">
        {icon && <span className="inline mr-1 align-middle">{icon}</span>}{label}
      </label>
      {children}
    </div>
  );
}

function CalcButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick}
      className={`flex items-center justify-center gap-2 py-3 rounded-lg border-2 text-sm font-semibold transition-all ${
        active ? "border-gold bg-gold/10 text-gold" : "border-border text-muted-foreground hover:border-gold/40 hover:text-foreground"
      }`}>
      <Calculator size={16} /> {children}
    </button>
  );
}

function Stat({ label, value, accent, green }: { label: string; value: string; accent?: boolean; green?: boolean }) {
  return (
    <div>
      <label className="text-muted-foreground text-xs block mb-1">{label}</label>
      <div className={`px-3 py-2 rounded-lg bg-background border border-border text-sm font-semibold ${
        accent ? "text-gold" : green ? "text-emerald-600" : "text-foreground"
      }`}>{value}</div>
    </div>
  );
}
