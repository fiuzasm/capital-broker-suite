import JSZip from "jszip";
import {
  formatDocumentBR,
  formatDateBR,
  formatCEP,
  formatCPF,
  formatCNPJ,
  formatDateLongBR,
} from "./format.js";
const xmlFilesToPatch = [
  "word/document.xml",
  "word/header1.xml",
  "word/header2.xml",
  "word/header3.xml",
  "word/footer1.xml",
  "word/footer2.xml",
  "word/footer3.xml",
];
function escapeXml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
function decodeXml(value) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}
function getPathValue(source, path2) {
  return path2.split(".").reduce((acc, key) => {
    if (!acc || typeof acc !== "object") return void 0;
    return acc[key];
  }, source);
}
function partnerQualification(snapshot) {
  const { partner } = snapshot;
  const address = partner.address;
  const docLabel = partner.person_type === "Pessoa Jurídica" ? "CNPJ/MF" : "CPF/MF";
  const entityText =
    partner.person_type === "Pessoa Jurídica"
      ? "pessoa jurídica de direito privado"
      : "pessoa física";
  const complement = address.complement ? `, ${address.complement}` : "";
  return `; ${entityText}, inscrita no ${docLabel} sob o nº ${formatDocumentBR(partner.document)}, com sede na ${address.street}, nº ${address.number}${complement}, ${address.neighborhood}, CEP nº ${formatCEP(address.zip_code)}, ${address.city} – ${address.state}, e-mail:`;
}
function representativeQualification(snapshot) {
  const representative = snapshot.representative;
  return `, ${representative.marital_status}, natural de ${representative.birthplace}, nascido em ${formatDateBR(representative.birth_date)}, profissão ${representative.profession}, portador de RG: ${representative.rg} ${representative.rg_issuer}, inscrito no CPF sob o n° ${formatCPF(representative.cpf)}`;
}
function bankLine1(snapshot) {
  const bank = snapshot.bank;
  const code = bank.code ? ` – ${bank.code}` : "";
  return `Banco ${bank.name}${code}/ Ag. ${bank.agency}/ `;
}
function bankLine2(snapshot) {
  const bank = snapshot.bank;
  const digit = bank.digit ? `-${bank.digit}` : "";
  return `Conta ${bank.account_type.toLowerCase()}: ${bank.account}${digit}`;
}
function buildValues(snapshot) {
  return {
    partner: {
      ...snapshot.partner,
      document: formatDocumentBR(snapshot.partner.document),
      cnpj: formatCNPJ(snapshot.partner.document),
      cpf: formatCPF(snapshot.partner.document),
      qualification: partnerQualification(snapshot),
      address: {
        ...snapshot.partner.address,
        zip_code: formatCEP(snapshot.partner.address.zip_code),
      },
    },
    representative: {
      ...snapshot.representative,
      cpf: formatCPF(snapshot.representative.cpf),
      birth_date: formatDateBR(snapshot.representative.birth_date),
      qualification: representativeQualification(snapshot),
    },
    bank: {
      ...snapshot.bank,
      line_1: bankLine1(snapshot),
      line_2: bankLine2(snapshot),
    },
    contract: {
      ...snapshot.contract,
      date_br: formatDateBR(snapshot.contract.date),
      date_long: formatDateLongBR(snapshot.contract.date),
      date_line: `${snapshot.contract.city}/${snapshot.contract.state}, ${formatDateLongBR(snapshot.contract.date)}.`,
    },
  };
}
function resolveTemplateValue(template, values) {
  return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, key) => {
    const value = getPathValue(values, key.trim());
    return value == null ? "" : String(value);
  });
}
function replaceTextInXml(xml, search, replacement) {
  const escapedSearch = escapeXml(search);
  const escapedReplacement = escapeXml(replacement);
  let next = xml.split(escapedSearch).join(escapedReplacement);
  if (next === xml) {
    next = xml.split(search).join(escapedReplacement);
  }
  return next;
}
async function generateContractDocx(template, mapping, snapshot) {
  const zip = await JSZip.loadAsync(template);
  const values = buildValues(snapshot);
  for (const name of xmlFilesToPatch) {
    const file = zip.file(name);
    if (!file) continue;
    let xml = await file.async("string");
    for (const rule of mapping) {
      xml = replaceTextInXml(
        xml,
        decodeXml(rule.match),
        resolveTemplateValue(rule.replace, values),
      );
    }
    xml = xml.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, key) =>
      escapeXml(String(getPathValue(values, key.trim()) ?? "")),
    );
    zip.file(name, xml);
  }
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
function buildPreviewText(snapshot) {
  const values = buildValues(snapshot);
  return [
    `PARCEIRO COMERCIAL: ${values.partner.legal_name}`,
    values.partner.qualification,
    `${values.representative.name}${values.representative.qualification}`,
    "",
    "DADOS BANCÁRIOS",
    values.bank.line_1,
    values.bank.line_2,
    "",
    values.contract.date_line,
    "",
    "ASSINATURA PARCEIRO COMERCIAL",
    values.partner.legal_name,
    values.representative.name,
    `CPF: ${values.representative.cpf}`,
  ].join("\n");
}
export { generateContractDocx, buildPreviewText, getPathValue };
