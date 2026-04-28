// Gera defesa comercial via Lovable AI Gateway
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { lead, bank } = await req.json();
    if (!lead) {
      return new Response(JSON.stringify({ error: "Lead ausente" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const apiKey = Deno.env.get("LOVABLE_API_KEY");
    if (!apiKey) throw new Error("LOVABLE_API_KEY não configurada");

    const fmt = (v: number | null | undefined) =>
      v != null
        ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(v))
        : "—";

    const ctx = `
DADOS DA OPERAÇÃO (Crédito com Garantia de Imóvel):
- Cliente: ${lead.client_name} (${lead.client_type})
- Cidade: ${lead.city ?? "—"}
- Estado civil: ${lead.marital_status ?? "—"}
- Renda mensal: ${fmt(lead.monthly_income)}
- Tipo de imóvel: ${lead.property_type ?? "—"}
- Imóvel ${lead.property_paid_off ? "QUITADO" : "ALIENADO"}
- Valor do imóvel: ${fmt(lead.property_value)}
- Crédito solicitado: ${fmt(lead.desired_credit)}
- LTV calculado: ${lead.ltv ?? "—"}%
- Finalidade do crédito: ${lead.credit_purpose ?? "—"}
- Tipo de operação: ${lead.operation_type ?? "—"}
- Score interno: ${lead.internal_score ?? "—"}/100
${bank ? `- Banco alvo: ${bank}` : ""}
`.trim();

    const resp = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          {
            role: "system",
            content:
              "Você é um analista comercial sênior da Ferreira Costa Capital, especializado em CGI (Crédito com Garantia de Imóvel). Escreva uma DEFESA COMERCIAL profissional, persuasiva e objetiva (máx 350 palavras) para apresentar a operação ao banco parceiro. Estruture em: 1) Apresentação do cliente; 2) Capacidade de pagamento; 3) Garantia oferecida; 4) Pontos fortes e mitigantes de risco; 5) Conclusão recomendando aprovação. Use linguagem formal bancária. NUNCA invente dados não fornecidos.",
          },
          { role: "user", content: ctx },
        ],
      }),
    });

    if (resp.status === 429) {
      return new Response(JSON.stringify({ error: "Limite de requisições atingido. Tente em instantes." }), {
        status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (resp.status === 402) {
      return new Response(JSON.stringify({ error: "Créditos de IA esgotados no workspace." }), {
        status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!resp.ok) {
      const t = await resp.text();
      console.error("AI error:", resp.status, t);
      return new Response(JSON.stringify({ error: "Erro ao gerar defesa" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const json = await resp.json();
    const text = json.choices?.[0]?.message?.content ?? "";
    return new Response(JSON.stringify({ defense: text }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: "Erro interno" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
