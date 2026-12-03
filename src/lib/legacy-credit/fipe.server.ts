import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  AUTO_EQUITY_FIPE_PROVIDER,
  getAutoEquityBaseModelName,
  isAutoEquityYearEligible,
  normalizeAutoEquityBrandName,
  parseVehicleModelYear,
} from "./auto-equity.js";

const base = "https://fipe.parallelum.com.br/api/v2";
const option = z.object({ code: z.union([z.string(), z.number()]), name: z.string() });
const options = z.array(option);
const vehicle = z.object({
  price: z.string(),
  brand: z.string(),
  model: z.string(),
  modelYear: z.number().int().optional(),
  fuel: z.string().optional(),
  codeFipe: z.string().optional(),
  referenceMonth: z.string().optional(),
});
const query = z
  .object({
    action: z.enum(["brands", "models", "modelVersions", "years", "detail"]),
    brandId: z
      .string()
      .regex(/^\d{1,8}$/)
      .optional(),
    modelId: z
      .string()
      .regex(/^\d{1,8}$/)
      .optional(),
    baseModel: z.string().min(1).max(100).optional(),
    yearId: z
      .string()
      .regex(/^\d{4}-\d{1,2}$/)
      .optional(),
    product: z.enum(["auto_equity", "vehicle_financing"]).optional(),
  })
  .strict();

const response = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const ordered = <T extends { name: string }>(list: T[]) =>
  list.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

async function upstream<T>(path: string, schema: z.ZodType<T>) {
  const result = await fetch(base + path, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(4500),
    redirect: "error",
  });
  if (!result.ok) throw new Error("fipe_upstream");
  return schema.parse(await result.json());
}

export async function fipeRequest(request: Request) {
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return response({ error: "Consulta FIPE inválida." }, 400);
  const token = request.headers.get("authorization")?.match(/^Bearer ([\w.-]{1,4096})$/)?.[1];
  if (!token) return response({ error: "Inicie sessão para consultar a FIPE." }, 401);
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY)
    return response({ error: "Consulta FIPE temporariamente indisponível." }, 503);
  try {
    const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      global: {
        headers: { Authorization: `Bearer ${token}` },
        fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(4000) }),
      },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: claims, error: invalidToken } = await client.auth.getClaims(token);
    if (invalidToken || !claims?.claims.sub)
      return response({ error: "Sessão inválida ou expirada." }, 401);
    const { data: operational, error: accessError } = await client.rpc("is_operational_user");
    if (accessError) return response({ error: "Consulta FIPE temporariamente indisponível." }, 503);
    if (operational !== true)
      return response({ error: "Acesso indisponível para este perfil." }, 403);

    const { action, brandId, modelId, baseModel, yearId, product } = parsed.data;
    const isFinancing = product === "vehicle_financing";
    if (action === "brands") {
      const brands = await upstream("/cars/brands", options);
      return response({
        brands: ordered(
          brands.flatMap((brand) => {
            const name = isFinancing ? brand.name : normalizeAutoEquityBrandName(brand.name);
            return name
              ? [{ code: String(brand.code), name, normalizedName: name, fipeName: brand.name }]
              : [];
          }),
        ),
      });
    }
    if (!brandId) return response({ error: "Informe a marca." }, 400);
    const modelsPath = `/cars/brands/${brandId}/models`;
    if (action === "models" || action === "modelVersions") {
      if (action === "modelVersions" && !baseModel)
        return response({ error: "Informe o modelo." }, 400);
      const models = await upstream(modelsPath, options);
      if (action === "modelVersions") {
        const versions = models.filter(
          (model) => getAutoEquityBaseModelName(model.name) === baseModel,
        );
        return response({
          versions: ordered(versions.map(({ code, name }) => ({ code: String(code), name }))),
        });
      }
      const grouped = new Map<string, number>();
      for (const model of models) {
        const group = getAutoEquityBaseModelName(model.name);
        if (group) grouped.set(group, (grouped.get(group) ?? 0) + 1);
      }
      return response({
        models: ordered([...grouped].map(([name, count]) => ({ code: name, name, count }))),
      });
    }
    if (!modelId) return response({ error: "Informe o modelo." }, 400);
    const yearsPath = `${modelsPath}/${modelId}/years`;
    if (action === "years") {
      const years = (await upstream(yearsPath, options))
        .filter((entry) => isFinancing || isAutoEquityYearEligible(entry.name))
        .sort((a, b) => parseVehicleModelYear(b.name) - parseVehicleModelYear(a.name))
        .map(({ code, name }) => ({ code: String(code), name }));
      return response({ years });
    }
    if (!yearId) return response({ error: "Informe o ano." }, 400);
    const detail = await upstream(`${yearsPath}/${yearId}`, vehicle);
    const brand = isFinancing ? detail.brand : normalizeAutoEquityBrandName(detail.brand);
    if (!brand) return response({ error: "Marca não permitida para Auto Equity." }, 422);
    const priceValue = Number(detail.price.replace(/\D/g, "")) / 100;
    if (priceValue <= 0) throw new Error("fipe_price");
    return response({
      detail: {
        ...detail,
        brand,
        priceValue,
        modelYear: detail.modelYear ?? parseVehicleModelYear(yearId),
        checkedAt: new Date().toISOString(),
        provider: AUTO_EQUITY_FIPE_PROVIDER,
      },
    });
  } catch {
    return response(
      {
        error: "Consulta FIPE temporariamente indisponível.",
        userMessage: "Não foi possível consultar a Tabela FIPE neste momento. Tente novamente.",
      },
      502,
    );
  }
}
