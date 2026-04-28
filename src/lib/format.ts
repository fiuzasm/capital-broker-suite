export const fmtBRL = (n: number | null | undefined) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(Number(n || 0));

export const fmtBRLFull = (n: number | null | undefined) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(n || 0));

export const fmtNumber = (n: number | null | undefined) =>
  new Intl.NumberFormat("pt-BR").format(Number(n || 0));

export const fmtPercent = (n: number | null | undefined) =>
  new Intl.NumberFormat("pt-BR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Number(n || 0) / 100);

export const fmtDate = (d: string | Date | null | undefined) =>
  d ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(d)) : "—";

export const STATUS_LABELS: Record<string, string> = {
  novo_lead: "Novo Lead",
  em_contato: "Em Contato",
  documentacao_pendente: "Doc. Pendente",
  documentacao_recebida: "Doc. Recebida",
  em_analise_interna: "Análise Interna",
  defesa_enviada_banco: "Defesa Enviada",
  aprovado: "Aprovado",
  reprovado: "Reprovado",
  contrato_emitido: "Contrato Emitido",
  pago: "Pago",
};

export const STATUS_ORDER = [
  "novo_lead","em_contato","documentacao_pendente","documentacao_recebida",
  "em_analise_interna","defesa_enviada_banco","aprovado","reprovado",
  "contrato_emitido","pago",
] as const;

export type LeadStatus = typeof STATUS_ORDER[number];

export const STATUS_COLORS: Record<string, string> = {
  novo_lead: "bg-blue-100 text-blue-800 border-blue-200",
  em_contato: "bg-indigo-100 text-indigo-800 border-indigo-200",
  documentacao_pendente: "bg-amber-100 text-amber-800 border-amber-200",
  documentacao_recebida: "bg-cyan-100 text-cyan-800 border-cyan-200",
  em_analise_interna: "bg-purple-100 text-purple-800 border-purple-200",
  defesa_enviada_banco: "bg-violet-100 text-violet-800 border-violet-200",
  aprovado: "bg-emerald-100 text-emerald-800 border-emerald-200",
  reprovado: "bg-red-100 text-red-800 border-red-200",
  contrato_emitido: "bg-teal-100 text-teal-800 border-teal-200",
  pago: "bg-green-100 text-green-800 border-green-200",
};
