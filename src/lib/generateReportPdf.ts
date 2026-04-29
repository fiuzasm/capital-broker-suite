import { jsPDF } from "jspdf";

const formatBRL = (v: number) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const HEADER_BG: [number, number, number] = [30, 35, 44];
const GOLD: [number, number, number] = [245, 179, 1];
const TEXT_DARK: [number, number, number] = [30, 30, 30];
const TEXT_MUTED: [number, number, number] = [110, 115, 125];
const BORDER: [number, number, number] = [220, 222, 228];
const ROW_ALT: [number, number, number] = [248, 249, 252];

export type ReportSection = {
  title: string;
  columns: { key: string; label: string; align?: "left" | "right"; format?: (v: any) => string }[];
  rows: Record<string, any>[];
  summary?: { label: string; value: string }[];
};

export type ReportPayload = {
  title: string;
  subtitle?: string;
  sections: ReportSection[];
};

export function generateReportPdf(payload: ReportPayload, fileName?: string) {
  const doc = new jsPDF("p", "mm", "a4");
  const W = 210;
  const H = 297;
  const margin = 14;
  const cW = W - margin * 2;

  function header() {
    doc.setFillColor(...HEADER_BG);
    doc.rect(0, 0, W, 22, "F");
    doc.setFillColor(...GOLD);
    doc.rect(0, 22, W, 1.2, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text("Ferreira Costa Capital", margin, 13);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.text("Relatório gerencial", margin, 18);
    doc.setFontSize(8);
    doc.text(new Date().toLocaleString("pt-BR"), W - margin, 13, { align: "right" });
  }

  function footer(page: number, total: number) {
    doc.setDrawColor(...BORDER);
    doc.line(margin, H - 14, W - margin, H - 14);
    doc.setFontSize(7);
    doc.setTextColor(...TEXT_MUTED);
    doc.text("FERREIRA COSTA CAPITAL LTDA — contato@ferreiracostacapital.com", margin, H - 9);
    doc.text(`Página ${page} de ${total}`, W - margin, H - 9, { align: "right" });
  }

  let y = 28;

  function ensureSpace(needed: number) {
    if (y + needed > H - 18) {
      doc.addPage();
      header();
      y = 28;
    }
  }

  // Título do relatório
  doc.setTextColor(...TEXT_DARK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(payload.title, margin, y);
  y += 5;
  if (payload.subtitle) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...TEXT_MUTED);
    doc.text(payload.subtitle, margin, y);
    y += 4;
  }
  y += 4;

  for (const section of payload.sections) {
    ensureSpace(20);
    // Título da seção
    doc.setTextColor(...TEXT_DARK);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(section.title, margin, y);
    y += 5;

    // Summary cards (linha de KPIs)
    if (section.summary?.length) {
      const cardW = cW / section.summary.length;
      doc.setDrawColor(...BORDER);
      doc.setFillColor(252, 252, 254);
      doc.roundedRect(margin, y, cW, 14, 1.5, 1.5, "FD");
      section.summary.forEach((s, i) => {
        const x = margin + cardW * i + 4;
        doc.setFontSize(7);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(...TEXT_MUTED);
        doc.text(s.label.toUpperCase(), x, y + 5);
        doc.setFontSize(10);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...TEXT_DARK);
        doc.text(s.value, x, y + 10.5);
      });
      y += 18;
    }

    // Tabela
    const cols = section.columns;
    const colW = cW / cols.length;
    ensureSpace(10);
    doc.setFillColor(...HEADER_BG);
    doc.rect(margin, y, cW, 7, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    cols.forEach((c, i) => {
      const align = c.align ?? "left";
      const x = align === "right" ? margin + colW * (i + 1) - 2 : margin + colW * i + 2;
      doc.text(c.label, x, y + 4.7, { align });
    });
    y += 7;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    section.rows.forEach((row, idx) => {
      ensureSpace(7);
      if (idx % 2 === 0) {
        doc.setFillColor(...ROW_ALT);
        doc.rect(margin, y, cW, 6, "F");
      }
      doc.setTextColor(...TEXT_DARK);
      cols.forEach((c, i) => {
        const raw = row[c.key];
        const value = c.format ? c.format(raw) : (raw ?? "—");
        const align = c.align ?? "left";
        const x = align === "right" ? margin + colW * (i + 1) - 2 : margin + colW * i + 2;
        doc.text(String(value).slice(0, 60), x, y + 4, { align });
      });
      y += 6;
    });

    if (section.rows.length === 0) {
      doc.setTextColor(...TEXT_MUTED);
      doc.text("Sem dados para exibir.", margin + 2, y + 4);
      y += 8;
    }
    y += 6;
  }

  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    if (p === 1) header();
    else header();
    footer(p, total);
  }

  doc.save(fileName ?? `relatorio_${Date.now()}.pdf`);
}

export const fmt = { brl: formatBRL };
