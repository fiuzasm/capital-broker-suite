const decimalKinds = new Set(["area", "money", "money_integer", "percent"]);
const digitGroups: Record<string, [number[], string[]]> = {
  cpf: [
    [3, 3, 3, 2],
    [".", ".", "-"],
  ],
  cnpj: [
    [2, 3, 3, 4, 2],
    [".", ".", "/", "-"],
  ],
  zip: [[5, 3], ["-"]],
  date: [
    [2, 2, 4],
    ["/", "/"],
  ],
  adult_date: [
    [2, 2, 4],
    ["/", "/"],
  ],
};

export function fieldDraft(kind: string, value: string) {
  const text = value.trim();
  if (!text) return "";
  if (decimalKinds.has(kind)) {
    const clean = text.replace(/^R\$\s*/, "").replace(/\s*(?:m²|%)$/, "");
    if (/^\d+\.\d{1,2}$/.test(clean)) return clean.replace(".", ",");
    return clean.includes(",") && /^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(clean)
      ? clean.replaceAll(".", "")
      : clean;
  }
  if ((kind === "date" || kind === "adult_date") && /^\d{4}-\d{2}-\d{2}$/.test(text))
    return text.split("-").reverse().join("/");
  if (kind === "phone" || kind === "telephone") {
    const digits = text.replace(/\D/g, "");
    if (digits.startsWith("55") && [12, 13].includes(digits.length)) return digits.slice(2);
  }
  return text;
}

export function fieldText(kind: string, value: string, editing = false) {
  const draft = fieldDraft(kind, value);
  if (!draft) return "";
  const pattern = digitGroups[kind];
  const digits = draft.replace(/\D/g, "");
  if (pattern && /^[\d./-]+$/.test(draft)) {
    const [groups, separators] = pattern;
    let offset = 0;
    return groups
      .map((size, index) => {
        const part = digits.slice(offset, offset + size);
        offset += size;
        return part ? (index ? separators[index - 1] : "") + part : "";
      })
      .join("");
  }
  if ((kind === "phone" || kind === "telephone") && /^[\d()+ .-]+$/.test(draft)) {
    const local = digits.slice(0, 11);
    const split = local.length > 10 ? 7 : 6;
    return local.length < 3
      ? local
      : "(" +
          local.slice(0, 2) +
          ") " +
          local.slice(2, split) +
          (local.length > split ? "-" + local.slice(split) : "");
  }
  if (!editing && decimalKinds.has(kind) && /^\d+(?:,\d{1,2})?$/.test(draft)) {
    const [integer, fraction = ""] = draft.split(",");
    const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    if (kind === "money" || kind === "money_integer")
      return "R$ " + grouped + "," + fraction.padEnd(2, "0");
    return fraction ? grouped + "," + fraction : integer;
  }
  return draft;
}

export function inputDraft(kind: string, value: string): string | null {
  if (!value) return "";
  if (digitGroups[kind] || kind === "phone" || kind === "telephone")
    return /^[\d./+ ()-]+$/.test(value) ? fieldText(kind, value, true) : null;
  if (decimalKinds.has(kind)) {
    const draft = fieldDraft(kind, value.replace(/\.$/, ","));
    return /^\d{0,12}(?:,\d{0,2})?$/.test(draft) ? draft : null;
  }
  if (kind === "integer") return /^\d{0,12}$/.test(value) ? value : null;
  return value;
}

export function fieldIssue(kind: string, value: string) {
  if (!value) return null;
  const draft = fieldDraft(kind, value);
  const digits = draft.replace(/\D/g, "");
  if (kind === "cpf" && digits.length !== 11) return "Informe os 11 dígitos do CPF.";
  if (kind === "cnpj" && digits.length !== 14) return "Informe os 14 dígitos do CNPJ.";
  if (kind === "zip" && digits.length !== 8) return "Informe os 8 dígitos do CEP.";
  if (
    (kind === "phone" && digits.length !== 11) ||
    (kind === "telephone" && ![10, 11].includes(digits.length))
  )
    return "Informe o telefone com DDD.";
  if (kind === "date" || kind === "adult_date") {
    const parts = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(draft);
    if (!parts) return "Use uma data válida no formato DD/MM/AAAA.";
    const [, day, month, year] = parts;
    const iso = [year, month, day].join("-");
    const parsed = new Date(iso + "T00:00:00Z");
    if (
      !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== iso ||
      parsed >= new Date()
    )
      return "Informe uma data de nascimento válida.";
  }
  if (decimalKinds.has(kind)) {
    const valid = /^\d{1,12}(?:,\d{1,2})?$/.test(draft);
    if (kind === "area" && (!valid || Number(draft.replace(",", ".")) <= 0))
      return "Informe uma área maior que zero, com até duas casas decimais.";
    if (!valid || (kind === "money_integer" && /,[0-9]*[1-9]/.test(draft)))
      return "Confira o valor informado.";
  }
  if (kind === "integer" && !/^\d{1,12}$/.test(value)) return "Informe um número inteiro.";
  return null;
}

export function fieldPayload(kind: string, value: string) {
  if (/^(cpf|cnpj|zip|phone|telephone)$/.test(kind))
    return fieldDraft(kind, value).replace(/\D/g, "");
  if (decimalKinds.has(kind)) return fieldDraft(kind, value).replace(",", ".");
  return fieldDraft(kind, value);
}
