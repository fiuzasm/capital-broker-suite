import { AUTO_EQUITY_PRODUCT_NAME } from "./auto-equity.js";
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
async function generateAutoEquitySimulationPdf(input) {
  const [logoData, { jsPDF }] = await Promise.all([loadLogo(), import("jspdf")]);
  const doc = new jsPDF("p", "mm", "a4");
  const W = 210;
  const H = 297;
  const margin = 12;
  const cW = W - margin * 2;
  const headerH = 28;
  const footerY = H - 27;
  const today = new Date().toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
  const termSummary =
    input.scenarios.length > 0
      ? input.scenarios.map((scenario) => `${scenario.condition.prazo}m`).join(" / ")
      : input.termMonths
        ? `${input.termMonths} meses`
        : "-";
  const headerColor = [30, 35, 44];
  const headerText = [255, 255, 255];
  const textDark = [30, 30, 30];
  const textMuted = [100, 105, 115];
  const borderColor = [200, 205, 215];
  const softBg = [252, 252, 254];
  const paleGold = [255, 248, 220];
  const gold = [230, 172, 45];
  const darkGold = [120, 80, 0];
  function drawHeader() {
    doc.setFillColor(...headerColor);
    doc.rect(0, 0, W, headerH, "F");
    doc.setFontSize(13);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...headerText);
    doc.text("Simulador de Crédito", margin, headerH / 2 + 4);
    if (logoData) {
      try {
        doc.addImage(logoData, "PNG", W - margin - 82, (headerH - 75.5) / 2, 82, 75.5);
        return;
      } catch {}
    }
    doc.setFontSize(10);
    doc.text("Ferreira Costa Capital", W - margin, headerH / 2 + 3, {
      align: "right",
    });
  }
  function drawFooter() {
    doc.setFontSize(6);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...textDark);
    doc.text("FERREIRA COSTA CAPITAL LTDA", W / 2, footerY, {
      align: "center",
    });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(5.5);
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
  function labelValue(label, value, x, yPos, width = 50) {
    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...textMuted);
    doc.text(label, x, yPos);
    doc.setFontSize(9.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...textDark);
    doc.text(value || "-", x, yPos + 5, {
      maxWidth: width,
    });
  }
  function drawSectionTitle(title, x, yPos) {
    doc.setFontSize(7);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkGold);
    doc.text(title.toUpperCase(), x, yPos);
  }
  function drawMetricCard(label, value, x, yPos, width, options = {}) {
    doc.setDrawColor(...(options.accent ? gold : borderColor));
    doc.setFillColor(...(options.accent ? paleGold : softBg));
    doc.roundedRect(x, yPos, width, 24, 2, 2, "FD");
    doc.setFontSize(6.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...textMuted);
    doc.text(label.toUpperCase(), x + 4, yPos + 7);
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...(options.accent ? darkGold : options.muted ? textMuted : textDark));
    doc.text(value || "-", x + 4, yPos + 15, {
      maxWidth: width - 8,
    });
  }
  function drawScenarioCard(scenario, index, x, yPos) {
    const cardW = (cW - 8) / 3;
    const condition = scenario.condition;
    const sameInstallment = Math.abs(scenario.firstInstallment - scenario.lastInstallment) < 0.01;
    const rateLabel = `${formatRate(condition.taxa)}% a.m.${condition.indexador ? ` + ${condition.indexador}` : ""}`;
    doc.setDrawColor(...(index === 0 ? gold : borderColor));
    doc.setFillColor(index === 0 ? 255 : 252, index === 0 ? 248 : 252, index === 0 ? 220 : 254);
    doc.roundedRect(x, yPos, cardW, 42, 2, 2, "FD");
    doc.setFontSize(6.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...textMuted);
    doc.text(`CENÁRIO ${String(index + 1).padStart(2, "0")}`, x + 4, yPos + 7);
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...textDark);
    doc.text(`${condition.prazo} meses`, x + 4, yPos + 17);
    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...textMuted);
    doc.text("Parcela estimada", x + 4, yPos + 25);
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...textDark);
    doc.text(formatBRL(scenario.firstInstallment), x + 4, yPos + 32, {
      maxWidth: cardW - 8,
    });
    doc.setFontSize(6.5);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...textMuted);
    doc.text(
      sameInstallment ? rateLabel : `Inicial ${formatBRL(scenario.firstInstallment)}`,
      x + 4,
      yPos + 38,
      {
        maxWidth: cardW - 8,
      },
    );
  }
  function drawNotice(yPos) {
    doc.setFillColor(...paleGold);
    doc.setDrawColor(...gold);
    doc.roundedRect(margin, yPos, cW, 28, 2, 2, "FD");
    doc.setFontSize(7);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkGold);
    doc.text("Observação importante", margin + 4, yPos + 7);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.2);
    doc.text(
      "Esta é uma simulação estimativa. A aprovação, taxa final, prazo, valor liberado e demais condições dependem da análise de crédito, validação do veículo e política da instituição financeira.",
      margin + 4,
      yPos + 13,
      {
        maxWidth: cW - 8,
      },
    );
    doc.text(
      "O veículo permanece com o cliente durante o contrato, ficando alienado à instituição financeira até a quitação da operação.",
      margin + 4,
      yPos + 21,
      {
        maxWidth: cW - 8,
      },
    );
  }
  const vehicleName = [input.vehicle.brand, input.vehicle.model, input.vehicle.version]
    .filter(Boolean)
    .join(" ");
  const ltvLabel = input.vehicle.value
    ? `${((input.requestedAmount / input.vehicle.value) * 100).toFixed(2).replace(".", ",")}%`
    : "-";
  drawHeader();
  let y = headerH + 10;
  doc.setFontSize(18);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...textDark);
  doc.text("Simulação Auto Equity", margin, y);
  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(...textMuted);
  doc.text("Crédito com garantia de veículo - pré-simulação comercial", margin, y + 6);
  doc.setDrawColor(...borderColor);
  doc.setFillColor(...softBg);
  doc.roundedRect(W - margin - 42, y - 8, 42, 11, 5, 5, "FD");
  doc.setFontSize(7);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...textMuted);
  doc.text(`Gerado em ${today}`, W - margin - 21, y - 1, {
    align: "center",
  });
  y += 15;
  drawMetricCard("Valor solicitado", formatBRL(input.requestedAmount), margin, y, 58, {
    accent: true,
  });
  drawMetricCard("Limite estimado", `Até ${formatBRL(input.potentialAmount)}`, margin + 63, y, 58);
  drawMetricCard("Valor FIPE", formatBRL(input.vehicle.value), margin + 126, y, 58);
  y += 34;
  drawSectionTitle("Dados do veículo", margin, y);
  y += 5;
  doc.setDrawColor(...borderColor);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(margin, y, cW, 36, 2, 2, "FD");
  labelValue("Cliente", input.customerName || "-", margin + 5, y + 8, 42);
  labelValue("Veículo", vehicleName || "-", margin + 54, y + 8, 72);
  labelValue("Ano/Modelo", input.vehicle.modelYear || "-", margin + 134, y + 8, 38);
  labelValue("Código FIPE", input.vehicle.fipeCode || "-", margin + 5, y + 23, 42);
  labelValue("Referência", input.vehicle.fipeReferenceMonth || "-", margin + 54, y + 23, 44);
  labelValue("LTV solicitado", ltvLabel, margin + 104, y + 23, 34);
  labelValue("Prazos", termSummary, margin + 144, y + 23, 38);
  y += 47;
  drawSectionTitle("Comparativo de prazos", margin, y);
  y += 5;
  if (input.scenarios.length > 0) {
    input.scenarios.slice(0, 3).forEach((scenario, index) => {
      drawScenarioCard(scenario, index, margin + index * ((cW - 8) / 3 + 4), y);
    });
    y += 50;
  } else {
    doc.setDrawColor(...borderColor);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin, y, cW, 32, 2, 2, "FD");
    labelValue("Produto", AUTO_EQUITY_PRODUCT_NAME, margin + 5, y + 9, 64);
    labelValue("Valor solicitado", formatBRL(input.requestedAmount), margin + 78, y + 9, 42);
    labelValue(
      "Prazo escolhido",
      input.termMonths ? `${input.termMonths} meses` : "-",
      margin + 128,
      y + 9,
      42,
    );
    labelValue("Taxa / parcela", "Após análise da instituição", margin + 5, y + 23, 64);
    labelValue("Data da simulação", today, margin + 78, y + 23, 42);
    labelValue("LTV solicitado", ltvLabel, margin + 128, y + 23, 42);
    y += 40;
  }
  drawNotice(Math.min(y + 4, footerY - 34));
  drawFooter();
  const fileName = `Simulacao_Auto_Equity_${formatBRL(input.requestedAmount).replace(/\s/g, "")}.pdf`;
  doc.save(fileName);
}
export { generateAutoEquitySimulationPdf };
