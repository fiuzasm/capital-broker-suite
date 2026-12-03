export function generateContractDocx(
  template: Uint8Array,
  mapping: { match: string; replace: string }[],
  snapshot: object,
): Promise<Uint8Array>;
export function buildPreviewText(snapshot: object): string;
export function getPathValue(source: unknown, path: string): unknown;
