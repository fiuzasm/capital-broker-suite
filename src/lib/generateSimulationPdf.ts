import { jsPDF } from "jspdf";
import type { SimulationResult } from "./amortization";

const formatBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const ROWS_FIRST_PAGE = 25;
const ROWS_OTHER_PAGES = 35;

export async function generateSimulationPdf(result: SimulationResult) {
  const doc = new jsPDF("p", "mm", "a4");
  const W = 210;
  const margin = 12;
  const cW = W - margin * 2;
  const p = result.params;

  const headerColor: [number, number, number] = [10, 31, 68];   // navy FC
  const headerText: [number, number, number] = [255, 255, 255];
  const accent: [number, number, number] = [201, 169, 97];      // gold FC
  const tableHeaderBg: [number, number, number] = [30, 45, 75];
  const rowEvenBg: [number, number, number] = [245, 247, 250];
  const rowOddBg: [number, number, number] = [255, 255, 255];
  const textDark: [number, number, number] = [30, 30, 30];
  const textMuted: [number, number, number] = [100, 105, 115];
  const borderColor: [number, number, number] = [210, 215, 225];

  function drawHeader(d: jsPDF) {
    const headerH = 26;
    d.setFillColor(...headerColor);
    d.rect(0, 0, W, headerH, "F");
    d.setFillColor(...accent);
    d.rect(0, headerH, W, 1.2, "F");

    d.setFontSize(13);
    d.setFont("helvetica", "bold");
    d.setTextColor(...headerText);
    d.text("Simulador de Crédito", margin, headerH / 2 + 4);

    d.setTextColor(...accent);
    d.setFontSize(9);
    d.setFont("helvetica", "bold");
    d.text("FERREIRA COSTA CAPITAL", W - margin, headerH / 2 + 1, { align: "right" });
    d.setFont("helvetica", "normal");
    d.setFontSize(7);
    d.setTextColor(...headerText);
    d.text("Crédito com Garantia de Imóvel", W - margin, headerH / 2 + 5.5, { align: "right" });
  }

  function drawSummary(d: jsPDF) {
    let y = 32;
    const boxH = 52;
    d.setDrawColor(...borderColor);
    d.setFillColor(252, 252, 254);
    d.roundedRect(margin, y, cW, boxH, 2, 2, "FD");

    const col1 = margin + 6;
    const col2 = margin + cW / 3 + 2;
    const col3 = margin + (cW * 2) / 3 - 2;
    const lbl = () => { d.setFontSize(7); d.setFont("helvetica", "normal"); d.setTextColor(...textMuted); };
    const val = () => { d.setFontSize(9); d.setFont("helvetica", "bold"); d.setTextColor(...textDark); };

    let ry = y + 8;
    lbl();
    d.text("Valor total do empréstimo", col1, ry);
    d.text("Valor líquido do empréstimo", col2, ry);
    d.text("Carência", col3, ry);
    ry += 5;
    val();
    d.text(formatBRL(p.loanValue), col1, ry);
    d.text(formatBRL(result.netValue), col2, ry);
    d.text(p.gracePeriodMonths === 0 ? "Sem carência" : `${p.gracePeriodMonths} ${p.gracePeriodMonths === 1 ? "mês" : "meses"}`, col3, ry);

    ry += 8;
    lbl();
    d.text("Taxa de juros a.m.", col1, ry);
    d.text("Quantidade de parcelas", col2, ry);
    d.text("Sistema de Amortização", col3, ry);
    ry += 5;
    val();
    d.text(`${p.rateMonth.toFixed(2).replace(".", ",")}% a.m.`, col1, ry);
    d.text(`${p.months} meses`, col2, ry);
    d.text(p.calcType === "price" ? "Price" : "SAC", col3, ry);

    ry += 8;
    lbl();
    d.text("Correção Monetária", col1, ry);
    d.text("Taxa de juros a.a.", col2, ry);
    d.text("CET", col3, ry);
    ry += 5;
    val();
    d.text("Pós-fixado com IPCA", col1, ry);
    d.text(`${result.annualRate}% a.a.`, col2, ry);
    d.text(`${result.cet}% a.m.`, col3, ry);

    return y + boxH + 4;
  }

  function drawTableHeader(d: jsPDF, y: number) {
    const colWidths = [10, 32, 26, 30, 24, 24, 40];
    const headers = ["#", "Saldo Devedor", "Amortização", "Juros", "Seguro MIP", "Seguro DFI", "Valor Parcela"];
    d.setFillColor(...tableHeaderBg);
    d.roundedRect(margin, y, cW, 7, 1, 1, "F");
    d.setFontSize(6.5);
    d.setFont("helvetica", "bold");
    d.setTextColor(255, 255, 255);
    let x = margin + 2;
    for (let i = 0; i < headers.length; i++) {
      d.text(headers[i], x, y + 4.5);
      x += colWidths[i];
    }
    return y + 8;
  }

  function drawTableRow(d: jsPDF, y: number, row: AmortRow, even: boolean) {
    const colWidths = [10, 32, 26, 30, 24, 24, 40];
    d.setFillColor(...(even ? rowEvenBg : rowOddBg));
    d.rect(margin, y, cW, 6, "F");
    d.setDrawColor(...borderColor);
    d.line(margin, y + 6, margin + cW, y + 6);
    d.setFontSize(6);
    d.setFont("helvetica", "normal");
    d.setTextColor(...textDark);
    const values = [String(row.n), formatBRL(row.balance), formatBRL(row.amortization), formatBRL(row.interest), formatBRL(row.seguroMip), formatBRL(row.seguroDfi), formatBRL(row.installment)];
    let x = margin + 2;
    for (let i = 0; i < values.length; i++) {
      d.text(values[i], x, y + 4);
      x += colWidths[i];
    }
    return y + 6;
  }

  function drawFooter(d: jsPDF) {
    const footerY = 272;
    d.setFillColor(255, 248, 220);
    d.roundedRect(margin, footerY, cW, 12, 1, 1, "F");
    d.setDrawColor(...accent);
    d.roundedRect(margin, footerY, cW, 12, 1, 1, "S");
    d.setFontSize(5.5);
    d.setFont("helvetica", "bold");
    d.setTextColor(120, 80, 0);
    d.text("Observação Importante:", margin + 3, footerY + 4);
    d.setFont("helvetica", "normal");
    d.setFontSize(5);
    d.text("Lembramos que este documento é APENAS UMA SIMULAÇÃO, a formalização desta proposta irá depender do laudo do imóvel oferecido", margin + 3, footerY + 7);
    d.text("como garantia, parecer jurídico de todos os envolvidos no contrato e a capacidade mensal de pagamento.", margin + 3, footerY + 10);

    d.setFontSize(5);
    d.setTextColor(...textMuted);
    d.setFont("helvetica", "normal");
    d.text("FERREIRA COSTA CAPITAL LTDA — Av. Luís Viana Filho, n°13223, Hangar Business Park, Torre 2, Sala 525, Salvador-BA — Tel: 71 3032-0473", W / 2, 291, { align: "center" });
    d.text("contato@ferreiracostacapital.com", W / 2, 295, { align: "center" });
  }

  drawHeader(doc);
  let y = drawSummary(doc);
  y = drawTableHeader(doc, y);

  const allRows = result.rows;
  let rowIdx = 0;
  let rowsOnThisPage = 0;
  while (rowIdx < allRows.length && rowsOnThisPage < ROWS_FIRST_PAGE) {
    y = drawTableRow(doc, y, allRows[rowIdx], rowIdx % 2 === 0);
    rowIdx++; rowsOnThisPage++;
  }
  drawFooter(doc);

  while (rowIdx < allRows.length) {
    doc.addPage();
    drawHeader(doc);
    y = 34;
    y = drawTableHeader(doc, y);
    rowsOnThisPage = 0;
    while (rowIdx < allRows.length && rowsOnThisPage < ROWS_OTHER_PAGES) {
      y = drawTableRow(doc, y, allRows[rowIdx], rowIdx % 2 === 0);
      rowIdx++; rowsOnThisPage++;
    }
    drawFooter(doc);
  }

  const fileName = `Simulacao_${p.calcType === "price" ? "Price" : "SAC"}_${formatBRL(p.loanValue).replace(/\s/g, "")}.pdf`;
  doc.save(fileName);
}

type AmortRow = SimulationResult["rows"][number];
