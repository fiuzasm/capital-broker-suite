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
  "aquisição sfi": "REAL_ESTATE_FINANCING",
  "aquisicao sfi": "REAL_ESTATE_FINANCING",
  acquisition_sfi: "REAL_ESTATE_FINANCING",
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
  const portal: Values = {};
  return fields.filter((field) => {
    if (
      field.when?.[0] === "cashme_client_is_owner" &&
      field.when[1] === "Não" &&
      portal.cashme_ownership_structure !== "Único proprietário PF"
    )
      return false;
    if (field.when && ![field.when[1]].flat().includes(portal[field.when[0]])) return false;
    portal[field.key] = bankValue(field, values);
    return true;
  });
}

type DocumentFact = { field: string; value: string; document_id?: string; role?: string };

/** Sugere dados somente para o documento explicitamente associado ao participante. */
export function sellerDocumentValues(
  key: string,
  values: Values,
  profile?: Record<string, DocumentFact[]>,
) {
  if (!key.startsWith("cashme_seller_") || !profile) return [];
  const spouse = key.startsWith("cashme_seller_spouse_");
  const prefix = spouse ? "cashme_seller_spouse_" : "cashme_seller_";
  const identity = values[prefix + "identity_doc"];
  const field = key.slice(prefix.length);
  if (!identity || !["name", "cpf", "birth_date", "email", "phone"].includes(field)) return [];

  const role = spouse ? "seller_spouse" : "seller";
  const facts = Object.values(profile)
    .flat()
    .filter((fact) => fact.document_id === identity);
  const digits = (value: string) => value.replace(/\D/g, "");
  const cpfs = [
    ...new Set(facts.filter((fact) => fact.field === "cpf").map((fact) => digits(fact.value))),
  ];
  const otherCpfs = [
    values.cpf,
    values.spouse_cpf,
    values[spouse ? "cashme_seller_cpf" : "cashme_seller_spouse_cpf"],
  ]
    .filter(Boolean)
    .map(digits);
  if (cpfs.length !== 1 || cpfs[0].length !== 11 || otherCpfs.includes(cpfs[0])) return [];
  if (values[prefix + "cpf"] && cpfs[0] !== digits(values[prefix + "cpf"])) return [];

  const matches = facts.filter(
    (fact) => fact.field === field && [role, "unknown"].includes(fact.role ?? "unknown"),
  );
  const candidates = [...new Set(matches.map((fact) => fact.value))];
  return candidates.length === 1 ? candidates : [];
}
