const formatBRL = (v) =>
  v.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
const formatInput = (raw) => {
  const digits = raw.replace(/\D/g, "");
  if (digits === "") return "";
  return parseInt(digits, 10).toLocaleString("pt-BR");
};
const parseBRL = (raw) => {
  const digits = raw.replace(/\D/g, "");
  return digits === "" ? 0 : parseInt(digits, 10);
};
const monthOptions = (max) =>
  Array.from(
    {
      length: max,
    },
    (_, index) => index + 1,
  );
export const annualToMonthlyRate = (annualRate) =>
  Number(((Math.pow(1 + annualRate / 100, 1 / 12) - 1) * 100).toFixed(4));
export const monthlyToAnnualRate = (monthlyRate) => (Math.pow(1 + monthlyRate / 100, 12) - 1) * 100;
export const formatRateInput = (value, decimals = 2) =>
  value.toFixed(decimals).replace(".", ",").replace(/,?0+$/, "");
const formatRateLabelValue = (value) =>
  value.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
export { formatBRL, formatInput, parseBRL, monthOptions, formatRateLabelValue, clamp };
