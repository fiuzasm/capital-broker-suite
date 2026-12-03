import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { partnerError } from "@/lib/partner-operations/operator";

export type Choice = { value: string; label: string };
export type Field = {
  name: string;
  label: string;
  required?: boolean;
  type?: "text" | "date" | "datetime-local";
  choices?: Choice[];
  multiple?: boolean;
};
export type Command = { label: string; fields: Field[]; sensitive?: boolean };

export const choices = (values: Record<string, string>) =>
  Object.entries(values).map(([value, label]) => ({ value, label }));
export const evidence = { name: "evidence", label: "Referência da evidência", required: true };
export const evidenceKey = {
  name: "evidence_key",
  label: "Identificador único da evidência",
  required: true,
};
const fieldValue = (field: Field, data: FormData) => {
  if (field.multiple) return data.getAll(field.name).map(String);
  const value = String(data.get(field.name) ?? "").trim();
  return value
    ? field.type === "datetime-local"
      ? new Date(value).toISOString()
      : value
    : undefined;
};

export function ActionForm({
  label,
  commands,
  mfa,
  onSubmit,
}: {
  label: string;
  commands: Record<string, Command>;
  mfa: boolean;
  onSubmit: (action: string, payload: Record<string, unknown>) => Promise<unknown>;
}) {
  const [action, setAction] = useState("");
  const [approved, setApproved] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();
  const selected = commands[action];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || pending || (selected.sensitive && (!mfa || !approved))) return;
    const body = new FormData(event.currentTarget);
    setPending(true);
    setNotice(undefined);
    try {
      const data = Object.fromEntries(
        selected.fields.map((field) => [field.name, fieldValue(field, body)]),
      );
      await onSubmit(action, data);
      setNotice({ error: false, text: "Alteração registrada." });
      setAction("");
      setApproved(false);
    } catch (error) {
      setNotice({ error: true, text: partnerError(error) });
    } finally {
      setPending(false);
    }
  }
  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="grid gap-3 rounded-lg border bg-card p-4"
    >
      <Label className="grid gap-2">
        {label}
        <select
          className="min-h-10 rounded-md border bg-background px-2"
          aria-label={label}
          value={action}
          onChange={(event) => {
            setAction(event.target.value);
            setApproved(false);
            setNotice(undefined);
          }}
        >
          <option value="">Selecione uma ação</option>
          {Object.entries(commands).map(([value, item]) => (
            <option key={value} value={value}>
              {item.label}
            </option>
          ))}
        </select>
      </Label>
      {selected && (
        <div key={action} className="grid gap-3 sm:grid-cols-2">
          {selected.fields.map((field) => (
            <Label key={field.name} className="grid gap-2">
              {field.label}
              {field.choices ? (
                <select
                  className="min-h-10 rounded-md border bg-background px-2"
                  aria-label={field.label}
                  name={field.name}
                  multiple={field.multiple}
                  required={field.required}
                >
                  {!field.multiple && <option value="">Selecione</option>}
                  {field.choices.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  name={field.name}
                  type={field.type ?? "text"}
                  required={field.required}
                  maxLength={1000}
                />
              )}
            </Label>
          ))}
        </div>
      )}
      {selected?.sensitive &&
        (mfa ? (
          <Label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={approved}
              onChange={(event) => setApproved(event.target.checked)}
            />
            Confirmo a ação e a evidência informada
          </Label>
        ) : (
          <p role="status" className="text-sm">
            Confirme a autenticação multifator para executar esta ação.
          </p>
        ))}
      {selected && (
        <Button type="submit" disabled={pending || (selected.sensitive && (!approved || !mfa))}>
          {pending ? "Registrando…" : "Registrar"}
        </Button>
      )}
      {notice && (
        <p role={notice.error ? "alert" : "status"} className="text-sm">
          {notice.text}
        </p>
      )}
    </form>
  );
}
