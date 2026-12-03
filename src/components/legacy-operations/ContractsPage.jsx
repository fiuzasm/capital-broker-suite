import { AdminStepUp } from "@/components/AdminStepUp";
import * as reactExports from "react";
import { supabase } from "@/integrations/supabase/client";
import { Navigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageContainer } from "@/components/PageHeader";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { formatDocumentBR } from "@/lib/legacy-contracts/format.js";
import { formatDateBR } from "@/lib/legacy-contracts/format.js";
import { formatCEP } from "@/lib/legacy-contracts/format.js";
import { formatCPF } from "@/lib/legacy-contracts/format.js";
import { formatCNPJ } from "@/lib/legacy-contracts/format.js";
import { formatPhoneBR } from "@/lib/legacy-contracts/format.js";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog } from "@/components/ui/dialog";
import { DialogContent } from "@/components/ui/dialog";
import { DialogHeader } from "@/components/ui/dialog";
import { DialogTitle } from "@/components/ui/dialog";
import { DialogFooter } from "@/components/ui/dialog";
import { Plus } from "lucide-react";
import { Search } from "lucide-react";
import { Download } from "lucide-react";
import { FileText } from "lucide-react";
import { Copy } from "lucide-react";
import { CircleX } from "lucide-react";
import { RotateCcw } from "lucide-react";
import { Save } from "lucide-react";
const todayInput = () => new Date().toISOString().slice(0, 10);
const EMPTY_SNAPSHOT = {
  partner: {
    person_type: "Pessoa Jurídica",
    legal_name: "",
    trade_name: "",
    document: "",
    email: "",
    phone: "",
    address: {
      zip_code: "",
      street: "",
      number: "",
      complement: "",
      neighborhood: "",
      city: "",
      state: "",
    },
  },
  representative: {
    name: "",
    cpf: "",
    rg: "",
    rg_issuer: "",
    marital_status: "",
    birthplace: "",
    birth_date: "",
    profession: "",
  },
  bank: {
    name: "",
    code: "",
    agency: "",
    account: "",
    digit: "",
    account_type: "Corrente",
    pix: "",
  },
  contract: {
    city: "Salvador",
    state: "BA",
    date: todayInput(),
  },
};
function ContractsPage() {
  const { role, loading, session } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = reactExports.useState(false);
  const [step, setStep] = reactExports.useState(1);
  const [selectedVersionId, setSelectedVersionId] = reactExports.useState("");
  const [snapshot, setSnapshot] = reactExports.useState(EMPTY_SNAPSHOT);
  const [preview, setPreview] = reactExports.useState("");
  const [search, setSearch] = reactExports.useState("");
  const [saving, setSaving] = reactExports.useState(false);
  const {
    data,
    isLoading,
    error: loadError,
  } = useQuery({
    queryKey: ["contracts-admin", session?.user.id],
    enabled: role === "admin" && !!session,
    retry: false,
    queryFn: async () => {
      const { data: authData } = await supabase.auth.getSession();
      const response = await fetch("/api/contracts", {
        headers: {
          Authorization: `Bearer ${authData.session?.access_token}`,
        },
      });
      if (!response.ok) throw new Error(response.status === 403 ? "mfa" : "storage");
      return response.json();
    },
  });
  const templates = data?.templates ?? [];
  const contracts = data?.contracts ?? [];
  const activeVersions = templates.flatMap((template) =>
    (template.contract_template_versions ?? [])
      .filter((version) => version.status === "ativo")
      .map((version) => ({
        template,
        version,
      })),
  );
  const selected = activeVersions.find((item) => item.version.id === selectedVersionId);
  const fields = selected?.version.fields_schema ?? [];
  const filteredContracts = reactExports.useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return contracts;
    return contracts.filter((contract) =>
      [
        contract.contract_number,
        contract.counterparty_name,
        contract.counterparty_document,
        contract.contract_templates?.name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [contracts, search]);
  const stats = {
    templates: templates.filter((template) => template.status === "ativo").length,
    generated: contracts.filter((contract) => contract.status === "gerado").length,
    drafts: contracts.filter((contract) => contract.status === "rascunho").length,
    month: contracts.filter((contract) => {
      const date = new Date(contract.created_at);
      const now = new Date();
      return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
    }).length,
  };
  if (loading)
    return (
      <PageContainer>
        <div className="py-20 text-center text-muted-foreground">Carregando...</div>
      </PageContainer>
    );
  if (role !== "admin") return <Navigate to="/dashboard" />;
  if (loadError)
    return (
      <PageContainer>
        <PageHeader
          title="Contratos"
          description="Modelos e documentos da Ferreira Costa Capital."
        />
        {loadError.message === "mfa" ? (
          <AdminStepUp onVerified={() => qc.invalidateQueries({ queryKey: ["contracts-admin"] })} />
        ) : (
          <p role="alert">Não foi possível carregar os contratos.</p>
        )}
      </PageContainer>
    );
  const resetFlow = () => {
    setStep(1);
    setSelectedVersionId(activeVersions[0]?.version.id ?? "");
    setSnapshot(EMPTY_SNAPSHOT);
    setPreview("");
  };
  const openGenerator = () => {
    resetFlow();
    setOpen(true);
  };
  const updateValue = (path, value) => {
    setSnapshot((current) => {
      const next = structuredClone(current);
      const parts = path.split(".");
      let target = next;
      for (const part of parts.slice(0, -1)) target = target[part];
      target[parts.at(-1)] = value;
      return next;
    });
  };
  const fetchCep = async (cep) => {
    const digits = cep.replace(/\D/g, "");
    if (digits.length !== 8) return;
    try {
      const response = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
      const payload = await response.json();
      if (payload.erro) return;
      setSnapshot((current) => ({
        ...current,
        partner: {
          ...current.partner,
          address: {
            ...current.partner.address,
            zip_code: formatCEP(digits),
            street: payload.logradouro || current.partner.address.street,
            neighborhood: payload.bairro || current.partner.address.neighborhood,
            city: payload.localidade || current.partner.address.city,
            state: payload.uf || current.partner.address.state,
          },
        },
      }));
    } catch {
      toast.info("Não foi possível consultar o CEP automaticamente.");
    }
  };
  const requestContract = async (action) => {
    setSaving(true);
    try {
      const response = await fetch("/api/contracts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({
          action,
          templateVersionId: selectedVersionId,
          snapshot,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        if (payload.missing?.length) {
          toast.error(`Preencha: ${payload.missing.join(", ")}`);
        } else {
          toast.error(payload.error ?? "Não foi possível salvar o contrato.");
        }
        return;
      }
      if (action === "preview") {
        setPreview(payload.preview ?? "");
        setStep(3);
        return;
      }
      toast.success(action === "draft" ? "Rascunho salvo" : "Contrato gerado");
      setOpen(false);
      qc.invalidateQueries({
        queryKey: ["contracts-admin"],
      });
    } catch {
      toast.error("Não foi possível concluir a operação. Tente novamente.");
    } finally {
      setSaving(false);
    }
  };
  const downloadContract = async (contract, type) => {
    const response = await fetch(`/api/contracts?download=${contract.id}&type=${type}`, {
      headers: {
        Authorization: `Bearer ${session?.access_token}`,
      },
    });
    if (!response.ok) {
      toast.error("Arquivo ainda não disponível.");
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${contract.contract_number || "contrato"}.${type}`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const cancelContract = async (contract) => {
    const reason = prompt(
      `Motivo do cancelamento de ${contract.contract_number || contract.counterparty_name}:`,
    );
    if (!reason) return;
    const response = await fetch("/api/contracts", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session?.access_token}`,
      },
      body: JSON.stringify({
        action: "cancel",
        id: contract.id,
        reason,
      }),
    });
    if (!response.ok) return toast.error("Não foi possível cancelar.");
    toast.success("Contrato cancelado");
    qc.invalidateQueries({
      queryKey: ["contracts-admin"],
    });
  };
  return (
    <PageContainer>
      <PageHeader
        title="Contratos"
        description="Gerador administrativo de contratos, modelos e rascunhos"
        eyebrow="Admin"
        actions={
          <Button onClick={openGenerator}>
            <Plus className="mr-2 h-4 w-4" />
            Gerar contrato
          </Button>
        }
      />
      <div className="grid grid-cols-1 gap-3 min-[430px]:grid-cols-2 md:grid-cols-4 md:gap-4">
        <Metric title="Modelos ativos" value={stats.templates} />
        <Metric title="Contratos gerados" value={stats.generated} />
        <Metric title="Rascunhos" value={stats.drafts} />
        <Metric title="Gerados neste mês" value={stats.month} />
      </div>
      <Card className="mt-5 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Contratos recentes</h2>
            <p className="text-sm text-muted-foreground">
              Histórico com snapshot dos dados usados na geração.
            </p>
          </div>
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar nome, CPF/CNPJ ou número..."
              className="pl-9"
            />
          </div>
        </div>
        <div className="overflow-x-auto rounded-xl border border-border/60">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60 text-xs uppercase tracking-[0.14em] text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left">Nº</th>
                <th className="px-4 py-3 text-left">Modelo</th>
                <th className="px-4 py-3 text-left">Contratante / Parceiro</th>
                <th className="px-4 py-3 text-left">CPF/CNPJ</th>
                <th className="px-4 py-3 text-left">Criado por</th>
                <th className="px-4 py-3 text-left">Data</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td className="px-4 py-8 text-center text-muted-foreground" colSpan={8}>
                    Carregando contratos...
                  </td>
                </tr>
              ) : filteredContracts.length === 0 ? (
                <tr>
                  <td className="px-4 py-8 text-center text-muted-foreground" colSpan={8}>
                    Nenhum contrato encontrado.
                  </td>
                </tr>
              ) : (
                filteredContracts.map((contract) => (
                  <tr className="border-t border-border/50" key={contract.id}>
                    <td className="px-4 py-3 font-semibold">
                      {contract.contract_number || "Rascunho"}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {contract.contract_templates?.name || "—"}
                      {" v"}
                      {contract.contract_template_versions?.version || "—"}
                    </td>
                    <td className="px-4 py-3">{contract.counterparty_name}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {formatDocumentBR(contract.counterparty_document || "") || "—"}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">Admin</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {new Date(contract.created_at).toLocaleDateString("pt-BR")}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-gold/10 px-2 py-1 text-xs font-bold uppercase text-gold">
                        {contract.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <IconButton
                          title="Baixar DOCX"
                          onClick={() => downloadContract(contract, "docx")}
                        >
                          <Download className="h-4 w-4" />
                        </IconButton>
                        <IconButton
                          title="Baixar PDF"
                          onClick={() => downloadContract(contract, "pdf")}
                        >
                          <FileText className="h-4 w-4" />
                        </IconButton>
                        <IconButton
                          title="Duplicar rascunho"
                          onClick={() => toast.info("Duplicação entra na próxima etapa.")}
                        >
                          <Copy className="h-4 w-4" />
                        </IconButton>
                        <IconButton title="Cancelar" onClick={() => cancelContract(contract)}>
                          <CircleX className="h-4 w-4" />
                        </IconButton>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] max-w-6xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Gerar contrato</DialogTitle>
          </DialogHeader>
          <StepIndicator step={step} />
          {step === 1 && (
            <div className="grid gap-3 md:grid-cols-2">
              {activeVersions.map(({ template, version }) => (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedVersionId(version.id);
                    setStep(2);
                  }}
                  className="rounded-2xl border border-border bg-card p-5 text-left transition hover:border-gold/60"
                  key={version.id}
                >
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-gold/10 text-gold">
                    <FileText className="h-6 w-6" />
                  </div>
                  <h3 className="text-lg font-bold">{template.name}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{template.description}</p>
                  <p className="mt-4 text-xs font-bold uppercase tracking-[0.16em] text-gold">
                    {"Versão "}
                    {version.version}
                  </p>
                </button>
              ))}
            </div>
          )}
          {step === 2 && (
            <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
              <div className="space-y-5">
                {groupFields(fields).map(([section, sectionFields]) => (
                  <Card className="p-4" key={section}>
                    <h3 className="mb-4 text-lg font-bold">{section}</h3>
                    <div className="grid gap-4 md:grid-cols-2">
                      {sectionFields.map((field) => (
                        <DynamicField
                          field={field}
                          snapshot={snapshot}
                          updateValue={updateValue}
                          onCepBlur={fetchCep}
                          key={field.key}
                        />
                      ))}
                    </div>
                  </Card>
                ))}
              </div>
              <Card className="p-4">
                <h3 className="mb-2 text-lg font-bold">Conferência rápida</h3>
                <p className="text-sm text-muted-foreground">
                  O contrato final será gerado a partir do DOCX original. Esta prévia serve para
                  revisar apenas os dados variáveis.
                </p>
                <pre className="mt-4 min-h-[360px] whitespace-pre-wrap rounded-xl border border-border bg-background p-4 text-xs text-muted-foreground">
                  {preview || "Clique em Revisar contrato para montar a pré-visualização."}
                </pre>
              </Card>
            </div>
          )}
          {step === 3 && (
            <div className="grid gap-5 lg:grid-cols-[0.8fr_1.2fr]">
              <Card className="p-4">
                <h3 className="text-lg font-bold">Resumo</h3>
                <dl className="mt-4 space-y-3 text-sm">
                  <Summary label="Modelo" value={selected?.template.name} />
                  <Summary label="Parceiro" value={snapshot.partner.legal_name} />
                  <Summary label="CPF/CNPJ" value={formatDocumentBR(snapshot.partner.document)} />
                  <Summary label="Representante" value={snapshot.representative.name} />
                  <Summary label="Data" value={formatDateBR(snapshot.contract.date)} />
                </dl>
              </Card>
              <Card className="p-4">
                <h3 className="mb-3 text-lg font-bold">Pré-visualização do contrato</h3>
                <pre className="max-h-[520px] whitespace-pre-wrap rounded-xl border border-border bg-background p-4 text-sm text-muted-foreground">
                  {preview}
                </pre>
              </Card>
            </div>
          )}
          <DialogFooter className="gap-2 sm:justify-between">
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => (step > 1 ? setStep(step - 1) : setOpen(false))}
              >
                <RotateCcw className="mr-2 h-4 w-4" />
                Voltar
              </Button>
              {step >= 2 && (
                <Button
                  variant="outline"
                  disabled={saving}
                  onClick={() => requestContract("draft")}
                >
                  <Save className="mr-2 h-4 w-4" />
                  Salvar rascunho
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              {step === 2 && (
                <Button
                  disabled={saving || !selectedVersionId}
                  onClick={() => requestContract("preview")}
                >
                  Revisar contrato
                </Button>
              )}
              {step === 3 && (
                <Button disabled={saving} onClick={() => requestContract("generate")}>
                  Gerar contrato DOCX
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
function Metric({ title, value }) {
  return (
    <Card className="p-5">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-muted-foreground">{title}</p>
      <p className="mt-3 text-3xl font-bold">{value}</p>
    </Card>
  );
}
function StepIndicator({ step }) {
  const steps = ["Modelo", "Dados", "Revisão", "Concluído"];
  return (
    <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {steps.map((label, index) => {
        const active = step >= index + 1;
        return (
          <div
            className={`rounded-xl border px-2 py-2 text-center text-[10px] font-bold uppercase tracking-wide sm:px-3 sm:text-xs ${active ? "border-gold bg-gold/10 text-gold" : "border-border text-muted-foreground"}`}
            key={label}
          >
            {index + 1}
            {" — "}
            {label}
          </div>
        );
      })}
    </div>
  );
}
function DynamicField({ field, snapshot, updateValue, onCepBlur }) {
  const value = String(getValue(snapshot, field.key) ?? field.defaultValue ?? "");
  const common = {
    value,
    onChange: (event) => {
      let next = event.target.value;
      if (field.type === "cpf") next = formatCPF(next);
      if (field.type === "cnpj") next = formatCNPJ(next);
      if (field.type === "cep") next = formatCEP(next);
      if (field.type === "phone") next = formatPhoneBR(next);
      updateValue(field.key, next);
    },
    onBlur: () => {
      if (field.type === "cep") onCepBlur(value);
    },
    className:
      "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-gold",
  };
  return (
    <div className="space-y-1.5">
      <Label>
        {field.label}
        {field.required ? <span className="text-gold">{" *"}</span> : null}
      </Label>
      {field.type === "select" ? (
        <select {...common}>
          <option value="">Selecione</option>
          {(field.options ?? []).map((option) => (
            <option value={option} key={option}>
              {option}
            </option>
          ))}
        </select>
      ) : (
        <Input
          {...common}
          type={field.type === "date" ? "date" : "text"}
          placeholder={field.required ? "Obrigatório" : "Opcional"}
        />
      )}
    </div>
  );
}
function Summary({ label, value }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-[0.14em] text-muted-foreground">{label}</dt>
      <dd className="font-semibold">{value || "—"}</dd>
    </div>
  );
}
function IconButton({ title, children, onClick }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className="rounded-lg border border-border bg-background p-2 text-muted-foreground hover:border-gold/60 hover:text-gold"
    >
      {children}
    </button>
  );
}
function groupFields(fields) {
  const grouped = new Map();
  fields.forEach((field) => {
    grouped.set(field.section, [...(grouped.get(field.section) ?? []), field]);
  });
  return Array.from(grouped.entries());
}
function getValue(source, path) {
  return path.split(".").reduce((acc, key) => {
    if (!acc || typeof acc !== "object") return void 0;
    return acc[key];
  }, source);
}
export { ContractsPage };
