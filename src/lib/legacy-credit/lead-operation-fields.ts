export const leadProducts = {
  cgi: "Home Equity",
  real_estate_financing: "Financiamento Imobiliário",
  auto_equity: "Auto Equity",
  vehicle_financing: "Financiamento de Automóvel",
  aval: "Crédito com Aval",
  receivables: "Crédito com Garantia de Recebíveis",
} as const;

export type LeadOperation = keyof typeof leadProducts;

type Field = {
  section: string;
  key: string;
  label: string;
  type?: "money" | "integer" | "choice" | "yesno";
  options?: Record<string, string>;
};

const financing: Field[] = [
  { section: "financing", key: "asset_value", label: "Valor do bem", type: "money" },
  { section: "financing", key: "down_payment", label: "Entrada", type: "money" },
  { section: "financing", key: "term_months", label: "Prazo solicitado (meses)", type: "integer" },
];

const customer: Field[] = [
  { section: "customer", key: "professional_time", label: "Tempo de atuação profissional" },
  { section: "customer", key: "state", label: "UF do proponente" },
];

const vehicle: Field[] = [
  { section: "vehicle", key: "brand", label: "Marca" },
  { section: "vehicle", key: "model", label: "Modelo" },
  { section: "vehicle", key: "version", label: "Versão" },
  { section: "vehicle", key: "manufacture_year", label: "Ano de fabricação", type: "integer" },
  { section: "vehicle", key: "model_year", label: "Ano-modelo", type: "integer" },
  { section: "vehicle", key: "city", label: "Cidade do veículo" },
  { section: "vehicle", key: "state", label: "UF do veículo" },
];

export const operationFields: Record<LeadOperation, Field[]> = {
  cgi: [],
  real_estate_financing: [
    ...customer,
    { section: "income_composition", key: "enabled", label: "Composição de renda", type: "yesno" },
    ...financing,
    {
      section: "property",
      key: "condition",
      label: "Situação do imóvel",
      type: "choice",
      options: { novo: "Novo", usado: "Usado" },
    },
    { section: "property", key: "city", label: "Cidade do imóvel" },
    { section: "property", key: "state", label: "UF do imóvel" },
    { section: "property", key: "neighborhood", label: "Bairro do imóvel" },
    { section: "property", key: "chosen", label: "Imóvel escolhido", type: "yesno" },
    {
      section: "property",
      key: "client_is_owner",
      label: "O cliente já é o proprietário do imóvel?",
      type: "yesno",
    },
    { section: "property", key: "use_fgts", label: "Uso de FGTS", type: "yesno" },
    { section: "property", key: "active_financing", label: "Financiamento ativo", type: "yesno" },
  ],
  auto_equity: [
    ...customer,
    ...vehicle,
    financing[0],
    { section: "vehicle", key: "plate", label: "Placa" },
    { section: "vehicle", key: "paid_off", label: "Veículo quitado", type: "yesno" },
    {
      section: "vehicle",
      key: "financial_institution",
      label: "Instituição do financiamento atual",
    },
    { section: "vehicle", key: "outstanding_balance", label: "Saldo devedor", type: "money" },
  ],
  vehicle_financing: [
    ...customer,
    { section: "customer", key: "employer", label: "Empresa onde trabalha ou atividade" },
    { section: "customer", key: "address_zip", label: "CEP do proponente" },
    ...vehicle,
    ...financing,
    { section: "vehicle", key: "chosen", label: "Veículo escolhido", type: "yesno" },
    { section: "vehicle", key: "dealership", label: "Concessionária ou loja" },
  ],
  aval: [{ section: "guarantee", key: "profile", label: "Perfil do avalista" }],
  receivables: [
    {
      section: "receivables",
      key: "monthly_sales_count",
      label: "Quantidade mensal de vendas",
      type: "integer",
    },
    {
      section: "receivables",
      key: "collateral_percent",
      label: "Percentual informado em garantia",
    },
    { section: "receivables", key: "delinquency_history", label: "Histórico de inadimplência" },
    { section: "receivables", key: "payer_concentration", label: "Concentração de pagadores" },
    {
      section: "receivables",
      key: "assigned_or_blocked",
      label: "Recebíveis cedidos ou bloqueados",
      type: "yesno",
    },
    {
      section: "receivables",
      key: "active_advance",
      label: "Antecipação em andamento",
      type: "yesno",
    },
    {
      section: "receivables",
      key: "currently_advanced_amount",
      label: "Valor antecipado atualmente",
      type: "money",
    },
    { section: "receivables", key: "types", label: "Tipos de recebíveis" },
    {
      section: "receivables",
      key: "monthly_average",
      label: "Média mensal de recebíveis",
      type: "money",
    },
    {
      section: "receivables",
      key: "total_portfolio",
      label: "Carteira total de recebíveis",
      type: "money",
    },
    {
      section: "receivables",
      key: "average_term_days",
      label: "Prazo médio (dias)",
      type: "integer",
    },
    { section: "receivables", key: "registry_institution", label: "Instituição registradora" },
  ],
};

export function leadOperation(value: string | null | undefined): LeadOperation | undefined {
  const key = value === "home_equity" ? "cgi" : value;
  return key && Object.hasOwn(leadProducts, key) ? (key as LeadOperation) : undefined;
}
