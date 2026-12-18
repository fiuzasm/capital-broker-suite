import { AsyncLocalStorage } from "node:async_hooks";

type Timings = Map<string, { count: number; elapsed: number }>;
const recorded = new AsyncLocalStorage<Timings>();

export async function bankSpan<T>(name: string, work: () => T | PromiseLike<T>): Promise<T> {
  const started = performance.now();
  try {
    return await work();
  } finally {
    const timings = recorded.getStore();
    if (timings) {
      const previous = timings.get(name) ?? { count: 0, elapsed: 0 };
      timings.set(name, {
        count: previous.count + 1,
        elapsed: previous.elapsed + performance.now() - started,
      });
    }
  }
}

export function withBankTimings(handler: () => Promise<Response>) {
  return recorded.run(new Map(), async () => {
    const response = await bankSpan("total", handler);
    const header = [...(recorded.getStore() ?? new Map())].map(
      ([key, value]) => key + ";dur=" + value.elapsed.toFixed(1) + ';desc="' + value.count + '"',
    );
    response.headers.set("Server-Timing", header.join(", "));
    return response;
  });
}
