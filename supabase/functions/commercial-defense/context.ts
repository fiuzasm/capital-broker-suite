type LeadSummary = {
  client_type: string;
  property_paid_off: boolean | null;
  property_value: number | null;
  desired_credit: number | null;
};

export function commercialDefenseContext(lead: LeadSummary) {
  const ratio = Number(lead.desired_credit) / Number(lead.property_value);
  const lowerBound = Math.floor(ratio * 10) * 10;
  const ltvBand =
    !Number.isFinite(ratio) || ratio <= 0
      ? null
      : ratio >= 1
        ? "100% ou mais"
        : `${lowerBound}% a menos de ${lowerBound + 10}%`;

  return {
    tipo_de_cliente: lead.client_type === "PJ" ? "PJ" : "PF",
    garantia_quitada: lead.property_paid_off,
    faixa_ltv: ltvBand,
  };
}
