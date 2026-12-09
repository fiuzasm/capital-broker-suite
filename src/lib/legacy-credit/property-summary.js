import { runProductSimulation as runSimulation } from "./amortization.ts";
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
async function generateSimpleSimulationPdf(input) {
  const [logoData, { jsPDF }] = await Promise.all([loadLogo(), import("jspdf")]);
  const doc = new jsPDF("p", "mm", "a4");
  const W = 210;
  const H = 297;
  const margin = 14;
  const cW = W - margin * 2;
  const headerH = 26;
  const footerY = H - 29;
  const contentBottom = footerY - 6;
  const today = new Date().toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
  const annualRate = ((Math.pow(1 + input.rateMonth / 100, 12) - 1) * 100)
    .toFixed(2)
    .replace(".", ",");
  const monthlyRateLabel = `${formatRate(input.rateMonth)}% a.m.`;
  const rateLabelMatchesCurrentRate = input.rateLabel?.includes(formatRate(input.rateMonth));
  const rateLabel =
    input.rateLabel && (rateLabelMatchesCurrentRate || input.omitGrace)
      ? input.rateLabel
      : `${monthlyRateLabel}${input.correctionLabel?.toLowerCase().includes("ipca") ? " + IPCA" : ""}`;
  const annualRateLabel = input.rateLabel?.includes("a.a.")
    ? input.rateLabel
    : `${annualRate}% a.a`;
  const headerColor = [30, 35, 44];
  const headerText = [255, 255, 255];
  const textDark = [30, 30, 30];
  const textMuted = [100, 105, 115];
  const borderColor = [200, 205, 215];
  function drawHeader() {
    doc.setFillColor(...headerColor);
    doc.rect(0, 0, W, headerH, "F");
    doc.setFontSize(13);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...headerText);
    doc.text("Simulador de Crédito", margin, headerH / 2 + 4);
    if (logoData) {
      try {
        const logoW = 82;
        const logoH = 75.5;
        doc.addImage(logoData, "PNG", W - margin - logoW, (headerH - logoH) / 2, logoW, logoH);
        return;
      } catch {}
    }
    doc.setTextColor(...headerText);
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.text("Ferreira Costa Capital", W - margin, headerH / 2 + 3, {
      align: "right",
    });
  }
  function drawFooter() {
    doc.setFontSize(7);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...textDark);
    doc.text("FERREIRA COSTA CAPITAL LTDA", W / 2, footerY, {
      align: "center",
    });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6);
    doc.setTextColor(...textMuted);
    doc.text(
      "Av. Luís Viana Filho, n°13223, Hangar Business Park, Torre 2, Sala 525, São Cristóvão, Salvador-BA",
      W / 2,
      footerY + 4,
      {
        align: "center",
      },
    );
    doc.text(
      "CEP: 41.500-300, Telefone: 71 3032-0473, e-mail: contato@ferreiracostacapital.com",
      W / 2,
      footerY + 8,
      {
        align: "center",
      },
    );
  }
  function startNewPage() {
    drawFooter();
    doc.addPage();
    drawHeader();
    y = headerH + 8;
  }
  function ensureSpace(requiredHeight) {
    if (y + requiredHeight > contentBottom) startNewPage();
  }
  drawHeader();
  let y = headerH + 8;
  for (const block of input.blocks) {
    ensureSpace(60);
    const result = runSimulation({
      calcType: input.calcType,
      loanValue: input.loanValue,
      emissionCostPct: 0,
      rateMonth: input.rateMonth,
      months: block.months,
      gracePeriodMonths: block.gracePeriod,
      seguroMipRate: 0.021,
      seguroDfi: 111,
      taxaAdm: 0,
    });
    const firstPaymentIdx = block.gracePeriod + 1;
    const firstInstallment =
      result.rows.length > firstPaymentIdx ? result.rows[firstPaymentIdx].installment : 0;
    const lastInstallment =
      result.rows.length > 1 ? result.rows[result.rows.length - 1].installment : 0;
    doc.setDrawColor(...borderColor);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin, y, cW, 28, 2, 2, "FD");
    const col1 = margin + 4;
    const col2 = margin + cW / 3;
    const col3 = margin + (cW * 2) / 3;
    let ry = y + 7;
    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...textMuted);
    doc.text(input.productName ? "Produto" : "Taxas de juros a.a.", col1, ry);
    doc.text("Quantidade de parcelas", col2, ry);
    doc.text(input.omitGrace ? "Data da simulação" : "Carência", col3, ry);
    ry += 4.5;
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...textDark);
    doc.text(input.productName ?? annualRateLabel, col1, ry, {
      maxWidth: 52,
    });
    doc.text(`${block.months} meses`, col2, ry);
    doc.text(
      input.omitGrace
        ? today
        : block.gracePeriod === 0
          ? "Sem carência"
          : `${block.gracePeriod} ${block.gracePeriod === 1 ? "mês" : "meses"}`,
      col3,
      ry,
    );
    ry += 6;
    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...textMuted);
    doc.text("Taxa / Correção:", col1, ry);
    doc.text("Valor total do empréstimo:", col2, ry);
    if (!input.omitGrace) doc.text("Data da simulação:", col3, ry);
    ry += 4.5;
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...textDark);
    doc.text(rateLabel, col1, ry, {
      maxWidth: 52,
    });
    doc.text(formatBRL(input.loanValue), col2, ry);
    if (!input.omitGrace) doc.text(today, col3, ry);
    y += 32;
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...textDark);
    doc.text(`Parcela Inicial: ${formatBRL(firstInstallment)}`, W / 2, y + 6, {
      align: "center",
    });
    doc.text(`Parcela Final: ${formatBRL(lastInstallment)}`, W / 2, y + 14, {
      align: "center",
    });
    y += 24;
  }
  ensureSpace(input.omitGrace ? 18 : 34);
  y += 4;
  if (!input.omitGrace) {
    doc.setFillColor(255, 235, 59);
    doc.roundedRect(margin + 10, y, cW - 20, 10, 1, 1, "F");
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...textDark);
    doc.text(
      "Observações: Caso tenha interesse ainda conseguimos uma carência de até 3 meses.",
      W / 2,
      y + 6,
      {
        align: "center",
      },
    );
    y += 16;
  }
  doc.setFontSize(7);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(...textMuted);
  doc.text(
    "Esses valores são simulados e passíveis de alteração de acordo com a análise de crédito.",
    W / 2,
    y,
    {
      align: "center",
    },
  );
  drawFooter();
  const fileName = `Simulacao_Simples_${formatBRL(input.loanValue).replace(/\s/g, "")}.pdf`;
  doc.save(fileName);
}
export { generateSimpleSimulationPdf };
