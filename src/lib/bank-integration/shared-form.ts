import type { z } from "zod";
import type { Bank, form } from "./contract";

export type Field = z.infer<typeof form>["fields"][number];
export type Values = Record<string, string>;
const products: Record<string, string> = {
  cgi: "HOME_EQUITY",
  home_equity: "HOME_EQUITY",
  "home equity": "HOME_EQUITY",
  auto_equity: "AUTO_EQUITY",
  "auto equity": "AUTO_EQUITY",
  real_estate_financing: "REAL_ESTATE_FINANCING",
  "financiamento imobiliário": "REAL_ESTATE_FINANCING",
  "limite de crédito": "GALLERIA_CREDIT_LIMIT",
};
export function leadProduct(operation?: string | null, name?: string | null) {
  const named = products[name?.trim().toLowerCase() ?? ""];
  const typed = products[operation?.trim().toLowerCase() ?? ""];
  return name?.trim() ? (named ?? null) : (typed ?? null);
}
export function destination(product: string | null, bank: Bank, available: string[]) {
  if (!product) return null;
  if (available.includes(product)) return product;
  if (
    product === "REAL_ESTATE_FINANCING" &&
    bank === "galleria" &&
    available.includes("GALLERIA_FINANCING_50_LTV")
  )
    return "GALLERIA_FINANCING_50_LTV";
  return null;
}
export function sharedKey(field: Field, values: Values) {
  const variant = field.form?.variant;
  return variant &&
    values.person_type === "Pessoa jurídica" &&
    variant.when[0] === "galleria_person_type"
    ? variant.key
    : (field.form?.key ?? field.key);
}
export function canonicalOption(field: Field, value: string) {
  return field.form?.options[value] ?? value;
}
export function bankValue(field: Field, values: Values) {
  const value = values[sharedKey(field, values)] ?? "";
  if (!field.options?.length) return value;
  return (
    field.options.find(
      (option) =>
        canonicalOption(field, option).localeCompare(value, "pt-BR", { sensitivity: "base" }) === 0,
    ) ?? ""
  );
}
export function visibleFields(fields: Field[], values: Values) {
  return fields.filter((field) => {
    if (!field.when) return true;
    const [key, choices] = field.when;
    const parent = fields.find((item) => item.key === key);
    return !!parent && [choices].flat().includes(bankValue(parent, values));
  });
}
