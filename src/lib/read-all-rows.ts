import { assertQuery } from "@/lib/query-failure";

const PAGE_SIZE = 500;

/** Read an authorized collection by immutable ID, independently of the API row cap. */
export async function readAllRows<Row extends { id: string }>(
  fetchPage: (
    after: string | undefined,
    limit: number,
  ) => PromiseLike<{
    data: Row[] | null;
    error: unknown;
    status: number;
  }>,
): Promise<Row[]> {
  const rows: Row[] = [];
  let after: string | undefined;
  while (true) {
    const page = assertQuery(await fetchPage(after, PAGE_SIZE)) ?? [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
    after = page[page.length - 1].id;
  }
}
