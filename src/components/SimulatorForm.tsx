import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Calculator, Download, TrendingUp, CheckCircle2, AlertCircle } from "lucide-react";
import { fmtBRLFull } from "@/lib/format";
import { simulate, type AmortizationType } from "@/lib/simulation";
import { matchBanks, type BankCriteria } from "@/lib/preAnalysis";
import { generateSimulationPdf } from "@/lib/simulationPdf";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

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

export function SimulatorForm({ defaults, brokerInfo }: Props) {
  const [propertyValue, setPropertyValue] = useState<number>(defaults?.propertyValue ?? 800000);
  const [creditAmount, setCreditAmount] = useState<number>(defaults?.creditAmount ?? 400000);
  const [termMonths, setTermMonths] = useState<number>(180);
  const [monthlyRate, setMonthlyRate] = useState<number>(1.19);
  const [amortization, setAmortization] = useState<AmortizationType>("PRICE");
  const [insurance, setInsurance] = useState<number>(0);
  const [adminFee, setAdminFee] = useState<number>(25);
  const [clientName, setClientName] = useState<string>(defaults?.clientName ?? "");

  const { data: banks = [] } = useQuery({
    queryKey: ["banks-active-sim"],
    queryFn: async (): Promise<BankCriteria[]> => {
      const { data } = await supabase.from("banks").select("*").eq("active", true);
      return (data ?? []) as BankCriteria[];
    },
  });

  const result = useMemo(() => {
    if (creditAmount <= 0 || termMonths <= 0 || monthlyRate <= 0) return null;
    return simulate({
      propertyValue, creditAmount, termMonths, monthlyRate,
      amortization,
      insuranceMonthly: insurance,
      adminFeeMonthly: adminFee,
    });
  }, [propertyValue, creditAmount, termMonths, monthlyRate, amortization, insurance, adminFee]);

  const matches = useMemo(() => {
    if (!result) return [];
    return matchBanks(banks, {
      property_value: propertyValue,
      desired_credit: creditAmount,
      monthly_income: defaults?.monthlyIncome ?? 0,
      property_type: defaults?.propertyType ?? null,
      client_type: defaults?.clientType ?? null,
    }, result.ltv);
  }, [banks, result, propertyValue, creditAmount, defaults]);

  const ltv = result?.ltv ?? 0;
  const ltvWarning = ltv > 60;

  const handleDownload = () => {
    if (!result) { toast.error("Preencha os dados para gerar o PDF"); return; }
    generateSimulationPdf(result, { propertyValue, creditAmount, termMonths, monthlyRate }, {
      clientName: clientName || defaults?.clientName,
      brokerName: brokerInfo?.fullName,
      brokerEmail: brokerInfo?.email,
      brokerPhone: brokerInfo?.phone,
      bankName: matches[0]?.bank.name,
    });
    toast.success("PDF gerado com sucesso");
  };

  return (
    <div className="grid lg:grid-cols-[1fr_400px] gap-6">
      {/* Inputs */}
      <Card className="p-6 space-y-5">
        <div className="flex items-center gap-2 pb-2 border-b">
          <div className="h-9 w-9 rounded-lg gradient-gold flex items-center justify-center">
            <Calculator className="h-4 w-4 text-gold-foreground" />
          </div>
          <div>
            <h3 className="font-bold text-primary">Dados da Operação</h3>
            <p className="text-xs text-muted-foreground">Crédito com Garantia de Imóvel</p>
          </div>
        </div>

        {!defaults?.clientName && (
          <div>
            <Label>Nome do cliente (opcional)</Label>
            <Input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Para constar no PDF" />
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <Label>Valor do imóvel</Label>
            <Input type="number" min={0} value={propertyValue} onChange={(e) => setPropertyValue(Number(e.target.value))} />
            <div className="text-xs text-muted-foreground mt-1">{fmtBRLFull(propertyValue)}</div>
          </div>
          <div>
            <Label>Valor do crédito</Label>
            <Input type="number" min={0} value={creditAmount} onChange={(e) => setCreditAmount(Number(e.target.value))} />
            <div className="text-xs text-muted-foreground mt-1">{fmtBRLFull(creditAmount)}</div>
          </div>
        </div>

        <div>
          <div className="flex justify-between mb-2">
            <Label>Prazo (meses)</Label>
            <span className="text-sm font-bold text-primary">{termMonths} meses ({Math.round(termMonths / 12)} anos)</span>
          </div>
          <Slider value={[termMonths]} min={12} max={240} step={12} onValueChange={(v) => setTermMonths(v[0])} />
        </div>

        <div>
          <div className="flex justify-between mb-2">
            <Label>Taxa de juros (% a.m.)</Label>
            <span className="text-sm font-bold text-primary">{monthlyRate.toFixed(2)}% a.m.</span>
          </div>
          <Slider value={[monthlyRate]} min={0.5} max={2.5} step={0.01} onValueChange={(v) => setMonthlyRate(v[0])} />
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <Label>Sistema</Label>
            <Select value={amortization} onValueChange={(v) => setAmortization(v as AmortizationType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="PRICE">Price (parcela fixa)</SelectItem>
                <SelectItem value="SAC">SAC (decrescente)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Seguro/mês (R$)</Label>
            <Input type="number" min={0} value={insurance} onChange={(e) => setInsurance(Number(e.target.value))} />
          </div>
          <div>
            <Label>Taxa adm/mês (R$)</Label>
            <Input type="number" min={0} value={adminFee} onChange={(e) => setAdminFee(Number(e.target.value))} />
          </div>
        </div>

        {ltvWarning && (
          <div className="flex items-start gap-2 p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-sm">
            <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0" />
            <div><strong>LTV de {ltv.toFixed(1)}%</strong> está acima do limite usual de 60% para CGI. Poucos bancos aceitarão.</div>
          </div>
        )}

        <Button onClick={handleDownload} disabled={!result} className="w-full gradient-primary text-white shadow-elegant">
          <Download className="h-4 w-4 mr-2" /> Baixar Proposta em PDF
        </Button>
      </Card>

      {/* Resultado */}
      <div className="space-y-4">
        <Card className="p-5 gradient-primary text-white shadow-elegant">
          <div className="text-xs uppercase tracking-wider text-gold/90 font-bold mb-3">Resultado da Simulação</div>
          {result ? (
            <div className="space-y-4">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-white/60">Parcela inicial</div>
                <div className="text-3xl font-bold">{fmtBRLFull(result.firstInstallment)}</div>
                {amortization === "SAC" && (
                  <div className="text-xs text-white/70 mt-1">Última: {fmtBRLFull(result.lastInstallment)}</div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-white/10">
                <Stat label="LTV" value={`${result.ltv.toFixed(1)}%`} />
                <Stat label="Taxa anual" value={`${result.annualRate.toFixed(2)}%`} />
                <Stat label="Total a pagar" value={fmtBRLFull(result.totalPaid)} />
                <Stat label="CET" value={`${result.cetAnnual.toFixed(2)}% a.a.`} />
              </div>
            </div>
          ) : <div className="text-white/60 text-sm">Preencha os dados ao lado para simular.</div>}
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp className="h-4 w-4 text-gold" />
            <h4 className="font-bold text-primary text-sm">Bancos compatíveis</h4>
          </div>
          {matches.length === 0 ? (
            <div className="text-xs text-muted-foreground">Nenhum banco cadastrado.</div>
          ) : (
            <div className="space-y-2">
              {matches.slice(0, 6).map((m) => (
                <div key={m.bank.id} className="flex items-center justify-between p-2 rounded-md bg-muted/40">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className={cn("h-4 w-4 flex-shrink-0", m.score >= 80 ? "text-emerald-600" : m.score >= 50 ? "text-amber-600" : "text-red-500")} />
                    <span className="text-sm font-medium truncate">{m.bank.name}</span>
                  </div>
                  <span className={cn("text-xs font-bold px-2 py-0.5 rounded",
                    m.score >= 80 ? "bg-emerald-100 text-emerald-800" :
                    m.score >= 50 ? "bg-amber-100 text-amber-800" :
                    "bg-red-100 text-red-700"
                  )}>{m.score}%</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-white/60">{label}</div>
      <div className="text-sm font-bold">{value}</div>
    </div>
  );
}
