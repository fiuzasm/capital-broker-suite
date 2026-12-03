export function productForOperation(operation: string | null | undefined) {
  switch (operation) {
    case "auto_equity":
      return "auto_equity";
    case "vehicle_financing":
      return "vehicle_financing";
    case "real_estate_financing":
      return "real_estate_financing";
    case "receivables":
      return "receivables";
    case "aval":
      return "aval";
    default:
      return "home_equity";
  }
}
