function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function first(...values: unknown[]) {
  return values.find(
    (value) => typeof value === "number" || (typeof value === "string" && value.trim()),
  );
}

export function leadDefaults(lead: Record<string, unknown>) {
  const data = record(lead.operation_data);
  const property = record(data.property);
  const financing = record(data.financing);
  const customer = record(data.customer);
  const vehicle = record(data.vehicle);
  const number = first(lead.property_number, property.number);
  const unnumbered =
    typeof number === "string" && /^(?:s\s*\/?\s*n\.?|sem n[uú]mero)$/i.test(number.trim());
  const hasNumber = !unnumbered && number != null && /\d/.test(String(number));
  const explicitNoNumber = property.no_number;
  const marital = typeof lead.marital_status === "string" ? lead.marital_status : "";
  const maritalLabels: Record<string, string> = {
    solteiro: "Solteiro",
    casado: "Casado",
    uniao_estavel: "União estável",
    divorciado: "Divorciado",
    viuvo: "Viúvo",
  };
  const values = {
    name: lead.client_name,
    cpf: lead.client_type === "PF" ? lead.tax_id : undefined,
    cnpj: lead.client_type === "PJ" ? lead.tax_id : undefined,
    cashme_company_tax_id: lead.client_type === "PJ" ? lead.tax_id : undefined,
    cashme_person_type: lead.client_type === "PJ" ? "Pessoa jurídica" : "Pessoa física",
    galleria_person_type: lead.client_type === "PJ" ? "Pessoa Jurídica" : "Pessoa Física",
    email: lead.email,
    phone: lead.phone,
    marital_status: maritalLabels[marital] ?? marital,
    birth_date: lead.birth_date,
    monthly_income: lead.monthly_income,
    occupation: lead.occupation,
    profession: lead.professional_situation,
    credit_amount: lead.desired_credit,
    property_value: lead.property_value,
    cashme_client_is_owner:
      property.client_is_owner === true
        ? "Sim"
        : property.client_is_owner === false
          ? "Não"
          : undefined,
    cashme_ownership_structure: property.ownership_structure,
    cashme_owner_confirmed:
      property.ownership_confirmed === true
        ? "Sim"
        : property.ownership_confirmed === false
          ? "Não"
          : undefined,
    property_zip: lead.property_cep,
    property_address: lead.property_street,
    property_number: hasNumber ? number : undefined,
    no_number: hasNumber
      ? explicitNoNumber === true
        ? ""
        : "Não"
      : unnumbered || explicitNoNumber === true
        ? "Sim"
        : undefined,
    property_city: first(lead.property_city, property.city),
    property_state: first(lead.property_state, property.state),
    property_neighborhood: first(lead.property_neighborhood, property.neighborhood),
    property_type: lead.property_type,
    city: first(lead.property_city, property.city),
    state: first(lead.property_state, property.state),
    property_purchase_price: first(
      property.purchase_price,
      financing.purchase_price,
      lead.operation_type === "real_estate_financing" ? financing.asset_value : undefined,
    ),
    property_area: first(lead.property_built_area, property.built_area),
    down_payment: financing.down_payment,
    term: financing.term_months,
    paying:
      lead.property_paid_off === true
        ? "Não"
        : lead.property_paid_off === false
          ? "Sim"
          : undefined,
    property_financed:
      lead.property_paid_off === true
        ? "Não"
        : lead.property_paid_off === false
          ? "Sim"
          : undefined,
    plate: vehicle.plate,
    make: vehicle.make,
    model: vehicle.model,
    model_year: vehicle.model_year,
    manufacture_year: vehicle.manufacture_year,
    complement: lead.property_complement,
    property_financed_balance: lead.property_remaining_balance,
    debt: lead.property_remaining_balance,
    spouse_name: lead.spouse_name,
    spouse_cpf: lead.spouse_tax_id,
    spouse_email: lead.spouse_email,
    spouse_phone: lead.spouse_phone,
    spouse_birth_date: lead.spouse_birth_date,
    residential_zip: lead.client_cep,
    residential_address: lead.client_street,
    residential_number: lead.client_number,
    residential_complement: lead.client_complement,
    residential_neighborhood: lead.client_neighborhood,
    residential_city: lead.client_city ?? lead.city,
    residential_state: first(lead.client_state, customer.state),
  };
  return Object.fromEntries(
    Object.entries(values)
      .filter(
        ([, value]) => (typeof value === "string" && value.trim()) || typeof value === "number",
      )
      .map(([key, value]) => [key, String(value)]),
  );
}
