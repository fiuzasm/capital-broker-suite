// CPF/CNPJ utilities — validação por dígitos verificadores e máscaras
export function onlyDigits(v: string): string {
  return (v ?? "").replace(/\D/g, "");
}

export function isValidCPF(input: string): boolean {
  const d = onlyDigits(input);
  if (d.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(d)) return false;
  const calc = (slice: number) => {
    let sum = 0;
    for (let i = 0; i < slice; i++) sum += parseInt(d[i], 10) * (slice + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === parseInt(d[9], 10) && calc(10) === parseInt(d[10], 10);
}

export function isValidCNPJ(input: string): boolean {
  const d = onlyDigits(input);
  if (d.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(d)) return false;
  const weights1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const weights2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const calc = (weights: number[]) => {
    let sum = 0;
    for (let i = 0; i < weights.length; i++) sum += parseInt(d[i], 10) * weights[i];
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(weights1) === parseInt(d[12], 10) && calc(weights2) === parseInt(d[13], 10);
}

export type TaxKind = "CPF" | "CNPJ" | "unknown";

export function detectTaxKind(input: string): TaxKind {
  const d = onlyDigits(input);
  if (d.length === 0) return "unknown";
  if (d.length <= 11) return "CPF";
  return "CNPJ";
}

export function formatCPF(d: string): string {
  const v = onlyDigits(d).slice(0, 11);
  return v
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

export function formatCNPJ(d: string): string {
  const v = onlyDigits(d).slice(0, 14);
  return v
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

export function formatTaxId(input: string): string {
  const d = onlyDigits(input);
  if (d.length <= 11) return formatCPF(d);
  return formatCNPJ(d);
}

export type TaxValidation = {
  kind: TaxKind;
  digits: string;
  isComplete: boolean;
  isValid: boolean;
  message: string | null;
};

export function validateTaxId(input: string): TaxValidation {
  const digits = onlyDigits(input);
  if (digits.length === 0) {
    return { kind: "unknown", digits, isComplete: false, isValid: false, message: null };
  }
  if (digits.length <= 11) {
    const isComplete = digits.length === 11;
    if (!isComplete) return { kind: "CPF", digits, isComplete, isValid: false, message: "CPF incompleto" };
    const ok = isValidCPF(digits);
    return { kind: "CPF", digits, isComplete, isValid: ok, message: ok ? null : "CPF inválido (dígitos verificadores não conferem)" };
  }
  const isComplete = digits.length === 14;
  if (!isComplete) return { kind: "CNPJ", digits, isComplete, isValid: false, message: "CNPJ incompleto" };
  const ok = isValidCNPJ(digits);
  return { kind: "CNPJ", digits, isComplete, isValid: ok, message: ok ? null : "CNPJ inválido (dígitos verificadores não conferem)" };
}
