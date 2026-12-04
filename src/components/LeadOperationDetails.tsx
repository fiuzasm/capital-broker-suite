import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import { fmtBRL } from "@/lib/format";
import {
  leadOperation,
  leadProducts,
  operationFields,
} from "@/lib/legacy-credit/lead-operation-fields";

type Lead = Pick<Tables<"leads">, "id" | "operation_type" | "operation_data" | "updated_at">;

function jsonObject(value: Json | undefined) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function LeadOperationDetails({ lead, onSaved }: { lead: Lead; onSaved: () => void }) {
  const [draft, setDraft] = useState<{ revision: string; values: Record<string, string> } | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const product = leadOperation(lead.operation_type);
  if (!product || product === "cgi") return null;

  const data = jsonObject(lead.operation_data);
  const fields = operationFields[product].map((field) => ({
    ...field,
    id: field.section + "." + field.key,
    value: jsonObject(data[field.section])[field.key],
    options: field.type === "yesno" ? { yes: "Sim", no: "Não" } : field.options,
  }));
  const formatted = (value: Json | undefined) =>
    Array.isArray(value)
      ? value.filter((v) => typeof v === "string").join(", ")
      : typeof value === "string" || typeof value === "number"
        ? String(value)
        : "";

  async function save() {
    if (!draft || saving) return;
    const edited = { ...data };
    for (const field of fields) {
      if (!Object.hasOwn(draft.values, field.id)) continue;
      const raw = draft.values[field.id].trim();
      const section = { ...jsonObject(edited[field.section]) };
      if (raw === "") {
        delete section[field.key];
      } else if (field.options) {
        if (!Object.hasOwn(field.options, raw))
          return toast.error(`Confira o campo ${field.label}.`);
        section[field.key] = field.type === "yesno" ? raw === "yes" : raw;
      } else if (field.type === "money" || field.type === "integer") {
        const numeric = Number(raw.replace(",", "."));
        const valid =
          field.type === "integer" ? /^\d+$/.test(raw) : /^\d+(?:[,.]\d{1,2})?$/.test(raw);
        if (!valid || !Number.isFinite(numeric) || numeric > Number.MAX_SAFE_INTEGER) {
          return toast.error(`Confira o campo ${field.label}.`);
        }
        section[field.key] = numeric;
      } else {
        section[field.key] = raw;
      }
      edited[field.section] = section;
    }
    const updates: { operation_data: Json; property_value?: number | null } = {
      operation_data: edited,
    };
    if (
      product === "real_estate_financing" &&
      Object.hasOwn(draft.values, "financing.asset_value")
    ) {
      const asset = jsonObject(edited.financing).asset_value;
      updates.property_value = typeof asset === "number" ? asset : null;
    }
    setSaving(true);
    try {
      const { data: updated, error } = await supabase
        .from("leads")
        .update(updates)
        .eq("id", lead.id)
        .eq("updated_at", draft.revision)
        .select("id")
        .maybeSingle();
      if (error || !updated) {
        toast.error("Os dados mudaram ou a edição não está autorizada. Atualize a ficha.");
        return;
      }
      setDraft(null);
      toast.success("Dados da operação salvos.");
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="space-y-4 border-border/60 p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">{leadProducts[product]}</h3>
        {!draft && (
          <Button
            variant="outline"
            onClick={() => setDraft({ revision: lead.updated_at, values: {} })}
          >
            Editar dados da operação
          </Button>
        )}
      </div>
      {draft ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map(({ id, label, type, options, value }) => {
              const current =
                typeof value === "boolean" ? (value ? "yes" : "no") : formatted(value);
              const update = (next: string) =>
                setDraft(
                  (active) => active && { ...active, values: { ...active.values, [id]: next } },
                );
              return (
                <Label className="grid gap-2" key={id}>
                  {label}
                  {options ? (
                    <select
                      className="min-h-10 rounded-md border bg-background px-3"
                      value={draft.values[id] ?? current}
                      onChange={(event) => update(event.target.value)}
                    >
                      <option value="">Selecione</option>
                      {Object.entries(options).map(([key, text]) => (
                        <option key={key} value={key}>
                          {text}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Input
                      value={draft.values[id] ?? current}
                      maxLength={120}
                      inputMode={
                        type === "money" ? "decimal" : type === "integer" ? "numeric" : "text"
                      }
                      onChange={(event) => update(event.target.value)}
                    />
                  )}
                </Label>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={saving || !Object.keys(draft.values).length}>
              Salvar dados da operação
            </Button>
            <Button type="button" variant="ghost" disabled={saving} onClick={() => setDraft(null)}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : (
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {fields.map(({ id, label, type, options, value }) => (
            <div className="flex justify-between gap-2" key={id}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd>
                {typeof value === "boolean"
                  ? value
                    ? "Sim"
                    : "Não"
                  : type === "money" && typeof value === "number"
                    ? fmtBRL(value)
                    : (options?.[formatted(value)] ?? formatted(value)) || "—"}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}
