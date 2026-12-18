import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Cloud, FolderSearch } from "lucide-react";
import { AdminStepUp } from "./AdminStepUp";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { supabase } from "@/integrations/supabase/client";
import { bankCall } from "@/lib/bank-integration/browser";
import { fieldPayload, inputDraft } from "@/lib/bank-integration/field-format";

type Folder = { id: string; name: string; path: string };

export function NextcloudLeadFolder({ lead }: { lead: string }) {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const assurance = useQuery({
    queryKey: ["bank-assurance"],
    queryFn: async () =>
      (await supabase.auth.mfa.getAuthenticatorAssuranceLevel()).data?.currentLevel,
  });
  const state = useQuery({
    queryKey: ["bank-lead", lead],
    enabled: assurance.data === "aal2",
    queryFn: ({ signal }) =>
      bankCall<{ client: string | null; requiresCpf: boolean }>({ action: "load", lead }, signal),
  });
  const [query, setQuery] = useState("");
  const [cpf, setCpf] = useState("");
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function run(action: "folderSearch" | "folderCreate" | "folderSelect") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (action === "folderSearch") {
        const found = await bankCall<Folder[]>({ action, lead, query });
        setFolders(found);
        setSelected("");
      } else {
        const result = await bankCall<{ reused_folder?: boolean }>({
          action,
          lead,
          ...(action === "folderSelect"
            ? { client: selected, confirmed: true }
            : cpf
              ? { cpf: fieldPayload("cpf", cpf) }
              : {}),
        });
        setMessage(
          result.reused_folder ? "Pasta existente vinculada pelo CPF." : "Pasta vinculada.",
        );
        setFolders(null);
        setSelected("");
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["bank-lead", lead] }),
          qc.invalidateQueries({ queryKey: ["bank-form", lead] }),
        ]);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Nextcloud indisponível.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <Cloud className="size-5 text-muted-foreground" aria-hidden="true" />
        <div>
          <h3 className="font-semibold">Pasta Nextcloud</h3>
          <p className="text-sm text-muted-foreground">
            {state.data?.client
              ? "Pasta vinculada a este lead"
              : "Associe a pasta de documentos do cliente"}
          </p>
        </div>
      </div>
      {assurance.isPending || state.isFetching ? <p role="status">Consultando vínculo…</p> : null}
      {assurance.data !== "aal2" &&
        !assurance.isPending &&
        (confirming ? (
          <AdminStepUp onVerified={() => void assurance.refetch()} />
        ) : (
          <Button type="button" variant="outline" onClick={() => setConfirming(true)}>
            Confirmar acesso administrativo
          </Button>
        ))}
      {state.error && (
        <p role="alert" className="text-destructive">
          {state.error.message}
        </p>
      )}
      {state.data && !state.data.client && (
        <details open>
          <summary className="cursor-pointer text-sm font-medium">Pesquisar ou criar pasta</summary>
          <div className="mt-3 space-y-3">
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (!busy) void run("folderSearch");
              }}
            >
              <label className="min-w-0 flex-1 text-sm">
                Nome da pasta
                <Input
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setFolders(null);
                    setSelected("");
                  }}
                  maxLength={120}
                  className="mt-1"
                />
              </label>
              <Button type="submit" variant="outline" disabled={busy}>
                <FolderSearch aria-hidden="true" /> Pesquisar
              </Button>
            </form>
            {folders &&
              (folders.length ? (
                <fieldset className="space-y-2">
                  <legend className="mb-1 text-sm font-medium">Pastas encontradas</legend>
                  <div className="max-h-52 space-y-1 overflow-y-auto">
                    {folders.map((folder) => (
                      <label
                        key={folder.id}
                        className="flex cursor-pointer items-start gap-3 rounded-lg border p-2 text-sm has-[:checked]:border-gold"
                      >
                        <input
                          type="radio"
                          name={"nextcloud-" + lead}
                          value={folder.id}
                          checked={selected === folder.id}
                          onChange={() => setSelected(folder.id)}
                        />
                        <span className="min-w-0 break-all">
                          {folder.name}
                          <small className="block text-muted-foreground">{folder.path}</small>
                        </span>
                      </label>
                    ))}
                  </div>
                  <Button
                    type="button"
                    disabled={busy || !selected}
                    onClick={() => void run("folderSelect")}
                  >
                    Confirmar associação
                  </Button>
                </fieldset>
              ) : (
                <p role="status" className="text-sm">
                  Nenhuma pasta corresponde à busca.
                </p>
              ))}
            {!state.data.client && (
              <div className="flex flex-wrap items-end gap-2">
                {state.data.requiresCpf && (
                  <label className="text-sm">
                    CPF do titular ou responsável
                    <Input
                      value={cpf}
                      inputMode="numeric"
                      maxLength={14}
                      className="mt-1"
                      onChange={(event) => {
                        const value = inputDraft("cpf", event.target.value);
                        if (value !== null) setCpf(value);
                      }}
                    />
                  </label>
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={
                    busy || (state.data.requiresCpf && cpf.replace(/\D/g, "").length !== 11)
                  }
                  onClick={() => void run("folderCreate")}
                >
                  Localizar pelo CPF ou criar pasta
                </Button>
              </div>
            )}
          </div>
        </details>
      )}
      {message && (
        <p className="text-sm text-emerald-700" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
