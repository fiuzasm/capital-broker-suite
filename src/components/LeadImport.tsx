import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { partnerRpc } from "@/lib/partner-operations/operator";
import type { parseLeadSpreadsheet } from "@/lib/legacy-credit/lead-spreadsheet";

type Sheet = Awaited<ReturnType<typeof parseLeadSpreadsheet>>;
type Report = { rows: { row: number; errors: string[] }[]; inserted: number };
const labels: Record<string, string> = {
  duplicado: "Duplicado",
  nome_invalido: "Nome ausente ou inválido",
  telefone_invalido: "Telefone inválido",
  email_invalido: "E-mail inválido",
  tipo_invalido: "Tipo deve ser PF ou PJ",
  corretor_invalido: "Corretor desconhecido ou ambíguo",
  corretor_fora_escopo: "Corretor fora da permissão do operador",
  texto_longo: "Texto acima do limite",
  property_value_invalido: "Valor do imóvel inválido",
  desired_credit_invalido: "Valor do crédito inválido",
  monthly_income_invalido: "Renda mensal inválida",
};

export function LeadImport() {
  const query = useQueryClient();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [committed, setCommitted] = useState(false);

  async function preview(file: File) {
    setBusy(true);
    setSheet(null);
    setReport(null);
    setCommitted(false);
    setError("");
    try {
      const { parseLeadSpreadsheet: parse } = await import("@/lib/legacy-credit/lead-spreadsheet");
      const parsed = await parse(file);
      const result = await partnerRpc<Report>("legacy_lead_import", {
        p_rows: parsed.records,
        p_commit: false,
      });
      setSheet(parsed);
      setReport(result);
    } catch (failure) {
      setError(
        failure instanceof Error && failure.message !== "42501"
          ? failure.message
          : "Importação disponível a operadores autorizados com MFA.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!sheet || busy || committed) return;
    setBusy(true);
    setError("");
    try {
      const result = await partnerRpc<Report>("legacy_lead_import", {
        p_rows: sheet.records,
        p_commit: true,
      });
      setReport(result);
      setCommitted(true);
      void query.invalidateQueries({ queryKey: ["leads-list"] });
    } catch {
      setError("Não foi possível confirmar. Atualize a prévia antes de tentar novamente.");
    } finally {
      setBusy(false);
    }
  }

  const valid = report?.rows.filter((row) => row.errors.length === 0).length ?? 0;
  return (
    <Dialog
      onOpenChange={(open) => {
        if (open) {
          void import("@/lib/legacy-credit/lead-spreadsheet").catch(() => {});
        } else {
          setSheet(null);
          setReport(null);
          setCommitted(false);
          setError("");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          Importar planilha
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Importar leads</DialogTitle>
        <DialogDescription>
          CSV ou XLSX com coluna Cliente. Veja a prévia antes de importar até 500 registros por
          lote.
        </DialogDescription>
        <Input
          aria-label="Planilha de leads"
          type="file"
          accept=".xlsx,.csv"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void preview(file);
          }}
        />
        {busy && <p role="status">Validando registros…</p>}
        {error && <p role="alert">{error}</p>}
        {sheet && report && (
          <>
            {sheet.ignored.length > 0 && <p>Colunas ignoradas: {sheet.ignored.join(", ")}</p>}
            <p role="status">
              {committed ? `${report.inserted} importado(s)` : `${valid} apto(s) para importar`} ·{" "}
              {report.rows.length - valid} com erro ou duplicados
            </p>
            <ul
              aria-label="Relatório por linha"
              className="max-h-64 divide-y overflow-y-auto text-sm"
            >
              {report.rows.map(({ row, errors }) => (
                <li key={row} className="py-2">
                  Linha {sheet.lines[row - 1]} · {sheet.records[row - 1]?.client_name || "Sem nome"}{" "}
                  ·{" "}
                  {errors.length
                    ? errors.map((code) => labels[code] ?? code).join(", ")
                    : committed
                      ? "Importado"
                      : "Apto"}
                </li>
              ))}
            </ul>
            {!committed && (
              <Button type="button" onClick={() => void confirm()} disabled={busy || valid === 0}>
                Confirmar importação dos aptos
              </Button>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
