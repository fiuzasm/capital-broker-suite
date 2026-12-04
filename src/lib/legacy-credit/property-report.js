const formatBRL = (v) =>
  v.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
const formatRate = (v) =>
  v.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
const ROWS_FIRST_PAGE = 25;
const ROWS_OTHER_PAGES = 35;
let logoDataUrl = null;
async function loadLogo() {
  if (logoDataUrl) return logoDataUrl;
  try {
    const resp = await fetch("/images/logo-fc-white.png");
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        logoDataUrl = reader.result;
        resolve(logoDataUrl);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
async function generateSimulationPdf(result, meta = {}) {
  const [logoData, { jsPDF }] = await Promise.all([loadLogo(), import("jspdf")]);
  const doc = new jsPDF("p", "mm", "a4");
  const W = 210;
  const margin = 12;
  const cW = W - margin * 2;
  const p = result.params;
  const monthlyRateLabel = `${formatRate(p.rateMonth)}% a.m.`;
  const metaRateMatchesCurrentRate = meta.rateLabel?.includes(formatRate(p.rateMonth));
  const displayedRateLabel =
    meta.rateLabel && metaRateMatchesCurrentRate ? meta.rateLabel : monthlyRateLabel;
  const displayedCorrectionLabel = meta.correctionLabel?.toLowerCase().includes("ipca")
    ? "+ IPCA"
    : (meta.correctionLabel ?? "");
  const headerColor = [30, 35, 44];
  const headerText = [255, 255, 255];
  const tableHeaderBg = [55, 65, 80];
  const rowEvenBg = [245, 247, 250];
  const rowOddBg = [255, 255, 255];
  const textDark = [30, 30, 30];
  const textMuted = [100, 105, 115];
  const borderColor = [210, 215, 225];
  function drawHeader(pageDoc) {
    const headerH = 26;
    pageDoc.setFillColor(...headerColor);
    pageDoc.rect(0, 0, W, headerH, "F");
    pageDoc.setFontSize(13);
    pageDoc.setFont("helvetica", "bold");
    pageDoc.setTextColor(...headerText);
    pageDoc.text("Simulador de Crédito", margin, headerH / 2 + 4);
    if (logoData) {
      try {
        const logoW = 82;
        const logoH = 75.5;
        pageDoc.addImage(logoData, "PNG", W - margin - logoW, (headerH - logoH) / 2, logoW, logoH);
      } catch {
        pageDoc.setTextColor(...headerText);
        pageDoc.setFontSize(10);
        pageDoc.setFont("helvetica", "bold");
        pageDoc.text("Ferreira Costa Capital", W - margin, headerH / 2 + 3, {
          align: "right",
        });
      }
    } else {
      pageDoc.setTextColor(...headerText);
      pageDoc.setFontSize(10);
      pageDoc.setFont("helvetica", "bold");
      pageDoc.text("Ferreira Costa Capital", W - margin, headerH / 2 + 3, {
        align: "right",
      });
    }
  }
  function drawSummary(pageDoc) {
    const y2 = 32;
    const boxH = 52;
    pageDoc.setDrawColor(...borderColor);
    pageDoc.setFillColor(252, 252, 254);
    pageDoc.roundedRect(margin, y2, cW, boxH, 2, 2, "FD");
    const col1 = margin + 6;
    const col2 = margin + cW / 3 + 2;
    const col3 = margin + (cW * 2) / 3 - 2;
    const lbl = () => {
      pageDoc.setFontSize(7);
      pageDoc.setFont("helvetica", "normal");
      pageDoc.setTextColor(...textMuted);
    };
    const val = () => {
      pageDoc.setFontSize(9);
      pageDoc.setFont("helvetica", "bold");
      pageDoc.setTextColor(...textDark);
    };
    let ry = y2 + 8;
    lbl();
    pageDoc.text(meta.productName ? "Produto" : "Valor total do empréstimo", col1, ry);
    pageDoc.text("Valor líquido do empréstimo", col2, ry);
    pageDoc.text("Carência", col3, ry);
    ry += 5;
    val();
    pageDoc.text(meta.productName ?? formatBRL(p.loanValue), col1, ry, {
      maxWidth: 54,
    });
    pageDoc.text(formatBRL(result.netValue), col2, ry);
    pageDoc.text(
      p.gracePeriodMonths === 0
        ? "Sem carência"
        : `${p.gracePeriodMonths} ${p.gracePeriodMonths === 1 ? "mês" : "meses"}`,
      col3,
      ry,
    );
    ry += 8;
    lbl();
    pageDoc.text("Taxa de juros", col1, ry);
    pageDoc.text("Quantidade de parcelas", col2, ry);
    pageDoc.text("Sistema de Amortização", col3, ry);
    ry += 5;
    val();
    pageDoc.text(displayedRateLabel, col1, ry, {
      maxWidth: 54,
    });
    pageDoc.text(`${p.months} meses`, col2, ry);
    pageDoc.text(p.calcType === "price" ? "Price" : "SAC", col3, ry);
    ry += 8;
    lbl();
    pageDoc.text("Correção Monetária", col1, ry);
    pageDoc.text("Taxa de juros a.a.", col2, ry);
    pageDoc.text("CET", col3, ry);
    ry += 5;
    val();
    pageDoc.text(displayedCorrectionLabel || "-", col1, ry, {
      maxWidth: 54,
    });
    pageDoc.text(`${result.annualRate}% a.a.`, col2, ry);
    pageDoc.text(`${result.cet}% a.m.`, col3, ry);
    return y2 + boxH + 4;
  }
  function drawTableHeader(pageDoc, y2) {
    const colWidths = [10, 32, 26, 30, 24, 24, 40];
    const headers = [
      "#",
      "Saldo Devedor",
      "Amortização",
      "Juros",
      "Seguro MIP",
      "Seguro DFI",
      "Valor Parcela",
    ];
    pageDoc.setFillColor(...tableHeaderBg);
    pageDoc.roundedRect(margin, y2, cW, 7, 1, 1, "F");
    pageDoc.setFontSize(6.5);
    pageDoc.setFont("helvetica", "bold");
    pageDoc.setTextColor(255, 255, 255);
    let x = margin + 2;
    for (let i = 0; i < headers.length; i++) {
      pageDoc.text(headers[i], x, y2 + 4.5);
      x += colWidths[i];
    }
    return y2 + 8;
  }
  function drawTableRow(pageDoc, y2, row, even) {
    const colWidths = [10, 32, 26, 30, 24, 24, 40];
    pageDoc.setFillColor(...(even ? rowEvenBg : rowOddBg));
    pageDoc.rect(margin, y2, cW, 6, "F");
    pageDoc.setDrawColor(...borderColor);
    pageDoc.line(margin, y2 + 6, margin + cW, y2 + 6);
    pageDoc.setFontSize(6);
    pageDoc.setFont("helvetica", "normal");
    pageDoc.setTextColor(...textDark);
    const values = [
      String(row.n),
      formatBRL(row.balance),
      formatBRL(row.amortization),
      formatBRL(row.interest),
      formatBRL(row.seguroMip),
      formatBRL(row.seguroDfi),
      formatBRL(row.installment),
    ];
    let x = margin + 2;
    for (let i = 0; i < values.length; i++) {
      pageDoc.text(values[i], x, y2 + 4);
      x += colWidths[i];
    }
    return y2 + 6;
  }
  function drawFooter(pageDoc) {
    const footerY = 272;
    pageDoc.setFillColor(255, 248, 220);
    pageDoc.roundedRect(margin, footerY, cW, 12, 1, 1, "F");
    pageDoc.setDrawColor(230, 172, 45);
    pageDoc.roundedRect(margin, footerY, cW, 12, 1, 1, "S");
    pageDoc.setFontSize(5.5);
    pageDoc.setFont("helvetica", "bold");
    pageDoc.setTextColor(120, 80, 0);
    pageDoc.text("Observação Importante:", margin + 3, footerY + 4);
    pageDoc.setFont("helvetica", "normal");
    pageDoc.setFontSize(5);
    pageDoc.text(
      "Lembramos que este documento é APENAS UMA SIMULAÇÃO, a formalização desta proposta irá depender do laudo do imóvel oferecido",
      margin + 3,
      footerY + 7,
    );
    pageDoc.text(
      "como garantia, parecer jurídico de todos os envolvidos no contrato e a capacidade mensal de pagamento.",
      margin + 3,
      footerY + 10,
    );
    pageDoc.setFontSize(5);
    pageDoc.setTextColor(...textMuted);
    pageDoc.setFont("helvetica", "normal");
    pageDoc.text(
      "FERREIRA COSTA CAPITAL LTDA — Av. Luís Viana Filho, n°13223, Hangar Business Park, Torre 2, Sala 525, Salvador-BA — Tel: 71 3032-0473",
      W / 2,
      291,
      {
        align: "center",
      },
    );
    pageDoc.text("contato@ferreiracostacapital.com", W / 2, 295, {
      align: "center",
    });
  }
  drawHeader(doc);
  let y = drawSummary(doc);
  y = drawTableHeader(doc, y);
  const allRows = result.rows;
  let rowIdx = 0;
  let rowsOnThisPage = 0;
  while (rowIdx < allRows.length && rowsOnThisPage < ROWS_FIRST_PAGE) {
    y = drawTableRow(doc, y, allRows[rowIdx], rowIdx % 2 === 0);
    rowIdx++;
    rowsOnThisPage++;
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
      rowIdx++;
      rowsOnThisPage++;
    }
    drawFooter(doc);
  }
  const fileName = `Simulacao_${p.calcType === "price" ? "Price" : "SAC"}_${formatBRL(p.loanValue).replace(/\s/g, "")}.pdf`;
  doc.save(fileName);
}
export { generateSimulationPdf };
