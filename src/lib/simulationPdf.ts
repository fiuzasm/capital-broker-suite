import { jsPDF } from "jspdf";
import { fmtBRLFull } from "./format";
import type { SimulationResult } from "./simulation";

export type PdfClientInfo = {
  clientName?: string;
  brokerName?: string;
  brokerEmail?: string;
  brokerPhone?: string;
  bankName?: string;
};

export function generateSimulationPdf(result: SimulationResult, input: {
  propertyValue: number; creditAmount: number; termMonths: number; monthlyRate: number;
}, info: PdfClientInfo = {}) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const NAVY: [number, number, number] = [10, 31, 68];
  const GOLD: [number, number, number] = [201, 169, 97];

  // Header
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, W, 90, "F");
  doc.setFillColor(...GOLD);
  doc.rect(0, 90, W, 4, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text("FERREIRA COSTA CAPITAL", 40, 40);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...GOLD);
  doc.text("CRÉDITO COM GARANTIA DE IMÓVEL · SIMULAÇÃO", 40, 58);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9);
  doc.text(new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" }), W - 40, 40, { align: "right" });

  // Cliente
  let y = 120;
  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Proposta de Simulação", 40, y);
  y += 8;
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(1);
  doc.line(40, y, W - 40, y);
  y += 18;

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(60, 60, 60);
  if (info.clientName) { doc.text(`Cliente: ${info.clientName}`, 40, y); y += 14; }
  if (info.brokerName) { doc.text(`Corretor: ${info.brokerName}`, 40, y); y += 14; }
  if (info.brokerPhone || info.brokerEmail) {
    doc.text(`Contato: ${[info.brokerPhone, info.brokerEmail].filter(Boolean).join(" · ")}`, 40, y);
    y += 14;
  }
  if (info.bankName) { doc.text(`Banco sugerido: ${info.bankName}`, 40, y); y += 14; }
  y += 8;

  // Quadro de condições
  doc.setFillColor(248, 248, 250);
  doc.roundedRect(40, y, W - 80, 130, 6, 6, "F");
  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Condições da operação", 56, y + 22);

  const colW = (W - 80 - 32) / 2;
  const items: Array<[string, string]> = [
    ["Valor do imóvel", fmtBRLFull(input.propertyValue)],
    ["Valor do crédito", fmtBRLFull(input.creditAmount)],
    ["Prazo", `${input.termMonths} meses`],
    ["Taxa de juros", `${input.monthlyRate.toFixed(2)}% a.m. · ${result.annualRate.toFixed(2)}% a.a.`],
    ["LTV", `${result.ltv.toFixed(1)}%`],
    ["Sistema", result.amortization === "PRICE" ? "Tabela Price (parcela fixa)" : "SAC (parcela decrescente)"],
  ];

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  let yy = y + 42;
  items.forEach((item, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 56 + col * (colW + 16);
    const yi = yy + row * 28;
    doc.setTextColor(120, 120, 130);
    doc.text(item[0].toUpperCase(), x, yi);
    doc.setTextColor(...NAVY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(item[1], x, yi + 14);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
  });
  y += 150;

  // Destaques
  doc.setFillColor(...NAVY);
  doc.roundedRect(40, y, W - 80, 90, 6, 6, "F");
  const cards: Array<[string, string]> = [
    ["1ª Parcela", fmtBRLFull(result.firstInstallment)],
    ["Última Parcela", fmtBRLFull(result.lastInstallment)],
    ["Total a pagar", fmtBRLFull(result.totalPaid)],
    ["CET", `${result.cetAnnual.toFixed(2)}% a.a.`],
  ];
  const cardW = (W - 80) / 4;
  cards.forEach((c, i) => {
    const x = 40 + i * cardW;
    doc.setTextColor(...GOLD);
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.text(c[0].toUpperCase(), x + cardW / 2, y + 30, { align: "center" });
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(13);
    doc.text(c[1], x + cardW / 2, y + 56, { align: "center" });
  });
  y += 110;

  // Tabela (primeiras 12 + últimas 3)
  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Memória de cálculo (primeiras parcelas)", 40, y);
  y += 14;

  const cols = [
    { label: "#", w: 30, align: "left" as const },
    { label: "Parcela", w: 110, align: "right" as const },
    { label: "Juros", w: 100, align: "right" as const },
    { label: "Amortização", w: 110, align: "right" as const },
    { label: "Saldo devedor", w: 130, align: "right" as const },
  ];
  let xh = 40;
  doc.setFillColor(...NAVY);
  doc.rect(40, y, W - 80, 22, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9);
  cols.forEach((c) => {
    doc.text(c.label, c.align === "right" ? xh + c.w - 8 : xh + 8, y + 14, { align: c.align });
    xh += c.w;
  });
  y += 22;

  const sample = [
    ...result.schedule.slice(0, 12),
    ...(result.schedule.length > 15 ? [{ n: -1, installment: 0, interest: 0, amortization: 0, balance: 0 }] : []),
    ...(result.schedule.length > 15 ? result.schedule.slice(-3) : []),
  ];

  doc.setFont("helvetica", "normal");
  doc.setTextColor(50, 50, 50);
  sample.forEach((row, idx) => {
    if (y > H - 80) { doc.addPage(); y = 60; }
    if (row.n === -1) {
      doc.setTextColor(150, 150, 150);
      doc.text("…", W / 2, y + 14, { align: "center" });
      doc.setTextColor(50, 50, 50);
      y += 18;
      return;
    }
    if (idx % 2 === 0) {
      doc.setFillColor(248, 248, 250);
      doc.rect(40, y, W - 80, 18, "F");
    }
    let x = 40;
    const cells = [
      String(row.n),
      fmtBRLFull(row.installment),
      fmtBRLFull(row.interest),
      fmtBRLFull(row.amortization),
      fmtBRLFull(row.balance),
    ];
    cols.forEach((c, i) => {
      doc.text(cells[i], c.align === "right" ? x + c.w - 8 : x + 8, y + 12, { align: c.align });
      x += c.w;
    });
    y += 18;
  });

  // Footer
  const footerY = H - 50;
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.5);
  doc.line(40, footerY, W - 40, footerY);
  doc.setTextColor(120, 120, 130);
  doc.setFontSize(8);
  doc.setFont("helvetica", "italic");
  doc.text(
    "Esta simulação não representa proposta firme de crédito. Valores e condições estão sujeitos a análise " +
    "de crédito, avaliação do imóvel e aprovação final pela instituição financeira parceira.",
    40, footerY + 14, { maxWidth: W - 80 }
  );
  doc.setFont("helvetica", "normal");
  doc.text("Ferreira Costa Capital · Crédito com Garantia de Imóvel", 40, footerY + 36);
  doc.text(`Página 1`, W - 40, footerY + 36, { align: "right" });

  const fileName = `simulacao-${(info.clientName || "cliente").toLowerCase().replace(/\s+/g, "-")}-${Date.now()}.pdf`;
  doc.save(fileName);
}
