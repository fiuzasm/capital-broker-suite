import { commercialDefenseContext } from "./context.ts";

type LeadSummary = Parameters<typeof commercialDefenseContext>[0];

export function requestCommercialDefense(lead: LeadSummary, apiKey: string, send = fetch) {
  return send("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      model: "google/gemini-2.5-flash",
      messages: [
        {
          role: "system",
          content:
            "Redija um rascunho de defesa comercial de crédito com garantia de imóvel para a Ferreira Costa Capital. Use até 350 palavras. Descreva pontos fortes, riscos e informações a verificar. Não invente dados nem indique aprovação ou capacidade de pagamento sem evidências.",
        },
        {
          role: "user",
          content: JSON.stringify(commercialDefenseContext(lead)),
        },
      ],
    }),
  });
}
