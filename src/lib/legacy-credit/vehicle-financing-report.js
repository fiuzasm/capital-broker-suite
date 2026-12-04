import { VEHICLE_FINANCING_DEFAULT_CONFIG } from "./vehicle-financing.js";
const formatBRL = (v) =>
  v.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
const formatPercent = (v, max = 4) =>
  v.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: max,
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
async function generateVehicleFinancingSimulationPdf(input) {
  const [logoData, { jsPDF }] = await Promise.all([loadLogo(), import("jspdf")]);
  const doc = new jsPDF("p", "mm", "a4");
  const W = 210;
  const H = 297;
  const margin = 12;
  const cW = W - margin * 2;
  const headerH = 28;
  const footerY = H - 24;
  const today = new Date().toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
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
    doc.setDrawColor(230, 233, 238);
    doc.line(margin, footerY - 6, W - margin, footerY - 6);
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
  function drawSectionTitle(title, x, yPos) {
    doc.setFontSize(7);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkGold);
    doc.text(title.toUpperCase(), x, yPos);
  }
  function labelValue(label, value, x, yPos, width = 50) {
    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...textMuted);
    doc.text(label, x, yPos);
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...textDark);
    doc.text(value || "-", x, yPos + 5, {
      maxWidth: width,
    });
  }
  function drawMetricCard(label, value, x, yPos, width, options = {}) {
    doc.setDrawColor(...(options.accent ? gold : borderColor));
    doc.setFillColor(...(options.accent ? paleGold : options.dark ? headerColor : softBg));
    doc.roundedRect(x, yPos, width, 26, 2, 2, "FD");
    doc.setFontSize(6.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...(options.dark ? headerText : textMuted));
    doc.text(label.toUpperCase(), x + 4, yPos + 7);
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...(options.accent ? darkGold : options.dark ? headerText : textDark));
    doc.text(value, x + 4, yPos + 17, {
      maxWidth: width - 8,
    });
  }
  function drawScenarioTable(yPos) {
    const scenarios = input.scenarios.slice(0, 6);
    const tableH2 = 14 + scenarios.length * 10;
    const cols = [margin + 8, margin + 68, margin + 128];
    doc.setDrawColor(...borderColor);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin, yPos, cW, tableH2, 2, 2, "FD");
    doc.setFillColor(...headerColor);
    doc.roundedRect(margin, yPos, cW, 12, 2, 2, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.4);
    doc.setTextColor(...headerText);
    doc.text("Prazo", cols[0], yPos + 8);
    doc.text("Parcela estimada", cols[1], yPos + 8);
    doc.text("Taxa utilizada", cols[2], yPos + 8);
    scenarios.forEach((scenario, index) => {
      const rowY = yPos + 12 + index * 10;
      const selected = scenario.termMonths === input.result.termMonths;
      if (selected) {
        doc.setFillColor(...paleGold);
        doc.rect(margin, rowY, cW, 10, "F");
      } else if (index % 2 === 1) {
        doc.setFillColor(...softBg);
        doc.rect(margin, rowY, cW, 10, "F");
      }
      doc.setFontSize(7.2);
      doc.setFont("helvetica", selected ? "bold" : "normal");
      doc.setTextColor(...(selected ? darkGold : textDark));
      doc.text(`${scenario.termMonths} meses`, cols[0], rowY + 6.5);
      doc.text(formatBRL(scenario.installmentAmount), cols[1], rowY + 6.5);
      doc.text(`${formatPercent(scenario.annualInterestRate, 2)}% a.a.`, cols[2], rowY + 6.5);
    });
    return tableH2;
  }
  function drawNotice(yPos) {
    const observations = doc.splitTextToSize(
      VEHICLE_FINANCING_DEFAULT_CONFIG.observations,
      cW - 10,
    );
    const disclaimer = doc.splitTextToSize(VEHICLE_FINANCING_DEFAULT_CONFIG.disclaimer, cW - 10);
    const noticeH = Math.max(27, 14 + (observations.length + disclaimer.length) * 3.6);
    doc.setFillColor(...paleGold);
    doc.setDrawColor(...gold);
    doc.roundedRect(margin, yPos, cW, noticeH, 2, 2, "FD");
    doc.setFontSize(7);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkGold);
    doc.text("Observação importante", margin + 4, yPos + 7);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.4);
    doc.text(observations, margin + 4, yPos + 14);
    doc.text(disclaimer, margin + 4, yPos + 14 + observations.length * 3.6 + 4);
    return noticeH;
  }
  const vehicleName = [
    input.simulation.vehicleBrand,
    input.simulation.vehicleVersion || input.simulation.vehicleModel,
  ]
    .filter(Boolean)
    .join(" ");
  drawHeader();
  let y = headerH + 10;
  doc.setFontSize(18);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...textDark);
  doc.text("Financiamento de Automóvel", margin, y);
  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(...textMuted);
  doc.text("Simulação comercial simplificada - condições sujeitas à análise", margin, y + 6);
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
  drawMetricCard(
    `${input.result.termMonths}x de`,
    formatBRL(input.result.installmentAmount),
    margin,
    y,
    58,
    {
      accent: true,
    },
  );
  drawMetricCard("Valor financiado", formatBRL(input.result.financedAmount), margin + 64, y, 58, {
    dark: true,
  });
  drawMetricCard("Entrada", formatBRL(input.simulation.downPayment), margin + 128, y, 58);
  y += 34;
  drawSectionTitle("Dados principais", margin, y);
  y += 5;
  doc.setDrawColor(...borderColor);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(margin, y, cW, 49, 2, 2, "FD");
  labelValue("Veículo", vehicleName || "-", margin + 5, y + 9, 86);
  labelValue("Ano", input.simulation.vehicleYear || "-", margin + 98, y + 9, 24);
  labelValue(
    "Condição",
    input.simulation.vehicleCondition === "novo" ? "Novo / 0 km" : "Seminovo / Usado",
    margin + 128,
    y + 9,
    48,
  );
  labelValue("Valor do veículo", formatBRL(input.result.vehicleValue), margin + 5, y + 25, 42);
  labelValue("Valor FIPE", formatBRL(input.result.fipeValue), margin + 55, y + 25, 42);
  labelValue(
    "Taxa",
    `${formatPercent(input.result.annualInterestRate, 2)}% a.a.`,
    margin + 105,
    y + 25,
    28,
  );
  labelValue(
    "Entrada",
    `${formatPercent(input.result.downPaymentPercentage, 2)}%`,
    margin + 5,
    y + 41,
    34,
  );
  labelValue(
    "Percentual financiado",
    `${formatPercent(input.result.financedPercentage, 2)}%`,
    margin + 55,
    y + 41,
    42,
  );
  labelValue(
    "Taxa mensal equivalente",
    `${formatPercent(input.result.monthlyInterestRate)}% a.m.`,
    margin + 105,
    y + 41,
    50,
  );
  y += 61;
  drawSectionTitle("Opções de prazo", margin, y);
  y += 5;
  const tableH = drawScenarioTable(y);
  y += tableH + 11;
  const maxNoticeY = footerY - 36;
  drawNotice(Math.min(y, maxNoticeY));
  drawFooter();
  const fileName = `Simulacao_Financiamento_Automovel_${formatBRL(input.result.financedAmount).replace(/\s/g, "")}.pdf`;
  doc.save(fileName);
}
export { generateVehicleFinancingSimulationPdf };
