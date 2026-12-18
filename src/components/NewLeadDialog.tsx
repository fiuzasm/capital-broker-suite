import { NextcloudLeadFolder } from "@/components/NextcloudLeadFolder";
import {
  leadOperation,
  leadProducts,
  operationFields,
} from "@/lib/legacy-credit/lead-operation-fields";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useNavigate } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import {
  User,
  Building2,
  Phone,
  Mail,
  MapPin,
  Home,
  Wallet,
  TrendingUp,
  UserCheck,
  ArrowRight,
  ArrowLeft,
  Check,
  Sparkles,
  Save,
  Trash2,
  FileClock,
  IdCard,
  AlertCircle,
  CheckCircle2,
  FileUp,
  X,
  Loader2,
  Paperclip,
  Heart,
  Briefcase,
  MapPinned,
} from "lucide-react";
import { formatTaxId, onlyDigits as digitsOnly, validateTaxId } from "@/lib/taxId";

const MARITAL_OPTIONS = [
  { v: "solteiro", label: "Solteiro(a)" },
  { v: "casado", label: "Casado(a)" },
  { v: "uniao_estavel", label: "União estável" },
  { v: "divorciado", label: "Divorciado(a)" },
  { v: "viuvo", label: "Viúvo(a)" },
] as const;

const PROPERTY_TYPES = ["Casa", "Apartamento", "Comercial", "Terreno", "Rural", "Galpão"] as const;

const CREDIT_PURPOSES = [
  { v: "capital_giro", label: "Capital de giro" },
  { v: "quitar_dividas", label: "Quitar dívidas" },
  { v: "investimento", label: "Investimento / Negócio próprio" },
  { v: "reforma", label: "Reforma / Construção" },
  { v: "compra_imovel", label: "Compra de outro imóvel" },
  { v: "estudos", label: "Estudos" },
  { v: "saude", label: "Saúde" },
  { v: "outro", label: "Outro" },
] as const;

const PROFESSIONAL_SITUATIONS = [
  { v: "assalariado", label: "Assalariado (CLT)" },
  { v: "autonomo", label: "Autônomo" },
  { v: "empresario", label: "Empresário / Sócio" },
  { v: "servidor", label: "Servidor Público" },
  { v: "aposentado", label: "Aposentado / Pensionista" },
  { v: "liberal", label: "Profissional Liberal" },
  { v: "outro", label: "Outro" },
] as const;

const UF_LIST = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
];

// Categorias de documentos exigidos no cadastro inicial
type DocSection = "titular" | "conjuge" | "imovel" | "empresa";
type DocCategory = {
  key: string;
  label: string;
  hint?: string;
  section: DocSection;
  forClientType?: "PF" | "PJ" | "both";
  conditional?: "spouse" | "not_paid_off" | "company_extra";
};
const DOC_CATEGORIES_BASE: DocCategory[] = [
  // Pessoais — titular
  {
    key: "rg_cnh",
    label: "RG ou CNH",
    hint: "Documento de identidade do titular",
    section: "titular",
    forClientType: "PF",
  },
  {
    key: "comp_residencia",
    label: "Comprovante de residência",
    hint: "Conta de luz, água ou telefone (até 90 dias)",
    section: "titular",
    forClientType: "PF",
  },
  {
    key: "irpf",
    label: "Declaração de IRPF",
    hint: "Última declaração entregue à Receita",
    section: "titular",
    forClientType: "PF",
  },
  {
    key: "recibo_irpf",
    label: "Recibo de entrega do IRPF",
    hint: "Recibo correspondente à declaração",
    section: "titular",
    forClientType: "PF",
  },
  // Cônjuge (condicional)
  {
    key: "rg_cnh_conjuge",
    label: "RG ou CNH",
    hint: "Documento de identidade do(a) cônjuge",
    section: "conjuge",
    conditional: "spouse",
  },
  {
    key: "comp_renda_conjuge",
    label: "Comprovante de renda",
    hint: "Holerite, IRPF ou extrato bancário",
    section: "conjuge",
    conditional: "spouse",
  },
  // Imóvel
  {
    key: "matricula",
    label: "Matrícula do imóvel",
    hint: "Atualizada (até 30 dias)",
    section: "imovel",
  },
  {
    key: "iptu",
    label: "Capa do IPTU",
    hint: "Página principal do carnê do ano vigente",
    section: "imovel",
  },
  {
    key: "cnd_imovel",
    label: "Certidão Negativa do Imóvel",
    hint: "Emitida pela prefeitura",
    section: "imovel",
  },
  // Imóvel não quitado
  {
    key: "saldo_devedor_doc",
    label: "Comprovante do saldo devedor",
    hint: "Extrato do banco com o valor restante",
    section: "imovel",
    conditional: "not_paid_off",
  },
  // Empresa (PJ)
  {
    key: "contrato_social",
    label: "Contrato Social",
    hint: "Última alteração consolidada",
    section: "empresa",
    forClientType: "PJ",
  },
  {
    key: "cartao_cnpj",
    label: "Cartão CNPJ",
    hint: "Emitido pela Receita Federal",
    section: "empresa",
    forClientType: "PJ",
  },
  {
    key: "balanco",
    label: "Balanço / DRE",
    hint: "Últimos 12 meses",
    section: "empresa",
    forClientType: "PJ",
  },
  {
    key: "faturamento",
    label: "Comprovante de faturamento",
    hint: "Últimos 6 meses",
    section: "empresa",
    forClientType: "PJ",
  },
];

function formatCEP(v: string) {
  const d = (v ?? "").replace(/\D/g, "").slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

type Props = { open: boolean; onOpenChange: (open: boolean) => void; returnFocus: () => void };

const STEPS = [
  { id: 1, label: "Contato", icon: User, desc: "Quem é o cliente" },
  { id: 2, label: "Operação", icon: Home, desc: "Imóvel e crédito" },
  { id: 3, label: "Atribuição", icon: UserCheck, desc: "Confirmação" },
  { id: 4, label: "Documentos", icon: Paperclip, desc: "Anexos (opcional)" },
];

// ---------- helpers ----------
function formatPhone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 10)
    return d.replace(/(\d{0,2})(\d{0,4})(\d{0,4}).*/, (_, a, b, c) =>
      [a && `(${a}`, a && a.length === 2 ? ") " : "", b, c && `-${c}`]
        .filter(Boolean)
        .join("")
        .trim(),
    );
  return d.replace(/(\d{2})(\d{5})(\d{0,4}).*/, "($1) $2-$3");
}
function onlyDigits(v: string) {
  return v.replace(/\D/g, "");
}
const ZERO_BRL = "R$ 0,00";
function formatCurrency(v: string) {
  const d = onlyDigits(v);
  const num = Number(d || "0") / 100;
  return num.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 2,
  });
}
function parseCurrency(v: string): number | null {
  const d = onlyDigits(v);
  if (!d) return null;
  const n = Number(d) / 100;
  return n === 0 ? null : n;
}
function isCurrencyEmpty(v: string) {
  const d = onlyDigits(v);
  return !d || Number(d) === 0;
}

const initialForm = {
  operation: "cgi" as keyof typeof leadProducts,
  operationFields: {} as Record<string, string>,
  client_name: "",
  phone: "",
  email: "",
  city: "",
  client_type: "PF" as "PF" | "PJ",
  tax_id: "",
  marital_status: "" as "" | "solteiro" | "casado" | "uniao_estavel" | "divorciado" | "viuvo",
  professional_situation: "",
  occupation: "",
  // cônjuge
  spouse_name: "",
  spouse_tax_id: "",
  spouse_phone: "",
  spouse_email: "",
  // imóvel
  property_type: "",
  property_paid_off: true,
  property_remaining_balance: ZERO_BRL,
  credit_purpose: "",
  property_cep: "",
  property_street: "",
  property_number: "",
  property_complement: "",
  property_neighborhood: "",
  property_city: "",
  property_state: "",
  property_value: ZERO_BRL,
  desired_credit: ZERO_BRL,
  monthly_income: ZERO_BRL,
  broker_id: "" as string,
};

type DraftPayload = { form: typeof initialForm; step: number; savedAt: number };

const DRAFT_PREFIX = "fc.lead-draft.";
const draftKey = (uid?: string) => `${DRAFT_PREFIX}${uid ?? "anon"}`;

function loadDraft(uid?: string): DraftPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(draftKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DraftPayload;
    // backwards-compat: garante tax_id presente
    parsed.form = { ...initialForm, ...parsed.form };
    return parsed;
  } catch {
    return null;
  }
}
function saveDraft(uid: string | undefined, data: DraftPayload) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(draftKey(uid), JSON.stringify(data));
  } catch {
    /* quota */
  }
}
function clearDraft(uid?: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(draftKey(uid));
  } catch {
    /* ignore */
  }
}
function isFormDirty(f: typeof initialForm) {
  return (
    f.operation !== "cgi" ||
    Object.values(f.operationFields).some(Boolean) ||
    f.client_name.trim() !== "" ||
    f.phone !== "" ||
    f.email !== "" ||
    f.city !== "" ||
    !isCurrencyEmpty(f.property_value) ||
    !isCurrencyEmpty(f.desired_credit) ||
    !isCurrencyEmpty(f.monthly_income) ||
    f.broker_id !== "" ||
    f.client_type !== "PF" ||
    f.tax_id !== "" ||
    f.marital_status !== "" ||
    f.professional_situation !== "" ||
    f.occupation !== "" ||
    f.spouse_name !== "" ||
    f.spouse_tax_id !== "" ||
    f.spouse_phone !== "" ||
    f.spouse_email !== "" ||
    f.property_type !== "" ||
    f.credit_purpose !== "" ||
    f.property_paid_off !== true ||
    !isCurrencyEmpty(f.property_remaining_balance) ||
    f.property_cep !== "" ||
    f.property_street !== "" ||
    f.property_number !== "" ||
    f.property_complement !== "" ||
    f.property_neighborhood !== "" ||
    f.property_city !== "" ||
    f.property_state !== ""
  );
}
function timeAgo(ts: number) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return "agora há pouco";
  const m = Math.floor(s / 60);
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `há ${h}h`;
  const d = Math.floor(h / 24);
  return `há ${d}d`;
}

// Sanitiza/normaliza um rascunho restaurado, ajustando inconsistências
function sanitizeDraft(
  raw: Partial<typeof initialForm> | undefined | null,
  opts: { validBrokerIds?: string[] } = {},
): { form: typeof initialForm; fixes: string[] } {
  const fixes: string[] = [];
  const f: typeof initialForm = { ...initialForm, ...(raw ?? {}) };

  for (const k of [
    "client_name",
    "phone",
    "email",
    "city",
    "tax_id",
    "broker_id",
    "marital_status",
    "professional_situation",
    "occupation",
    "spouse_name",
    "spouse_tax_id",
    "spouse_phone",
    "spouse_email",
    "property_type",
    "credit_purpose",
    "property_cep",
    "property_street",
    "property_number",
    "property_complement",
    "property_neighborhood",
    "property_city",
    "property_state",
  ] as const) {
    if (typeof f[k] !== "string") {
      (f as any)[k] = "";
      fixes.push(`Campo ${k} restaurado`);
    }
  }
  f.operation = leadOperation(f.operation) ?? "cgi";
  f.operationFields = Object.fromEntries(
    operationFields[f.operation].flatMap(({ section, key }) => {
      const name = section + "." + key;
      const value = f.operationFields?.[name];
      return typeof value === "string" ? [[name, value]] : [];
    }),
  );
  if (typeof f.property_paid_off !== "boolean") f.property_paid_off = true;

  if (f.client_type !== "PF" && f.client_type !== "PJ") {
    f.client_type = "PF";
    fixes.push("Tipo de cliente ajustado para PF");
  }

  if (f.phone) {
    const reformatted = formatPhone(f.phone);
    if (reformatted !== f.phone) f.phone = reformatted;
  }
  if (f.spouse_phone) {
    f.spouse_phone = formatPhone(f.spouse_phone);
  }
  if (f.property_cep) {
    f.property_cep = formatCEP(f.property_cep);
  }
  if (f.property_state) {
    const uf = f.property_state.toUpperCase();
    f.property_state = UF_LIST.includes(uf) ? uf : "";
    if (!f.property_state) fixes.push("UF do imóvel inválida foi removida");
  }

  for (const k of ["property_value", "desired_credit", "monthly_income"] as const) {
    f[k] = formatCurrency(typeof f[k] === "string" ? f[k] : "");
  }

  if (f.tax_id) {
    const digits = digitsOnly(f.tax_id).slice(0, 14);
    f.tax_id = formatTaxId(digits);
    const v = validateTaxId(f.tax_id);

    if (v.kind !== "unknown") {
      const desiredType = v.kind === "CPF" ? "PF" : "PJ";
      if (f.client_type !== desiredType) {
        f.client_type = desiredType;
        fixes.push(`Tipo ajustado para ${desiredType} de acordo com o ${v.kind}`);
      }
    }

    if (digits.length > 0 && !v.isValid && (digits.length === 11 || digits.length === 14)) {
      f.tax_id = "";
      fixes.push("Documento inválido foi removido");
    }
  }

  // Cônjuge: se estado civil não é casado/união estável, limpa
  const isMarried = f.marital_status === "casado" || f.marital_status === "uniao_estavel";
  if (!isMarried && (f.spouse_name || f.spouse_tax_id || f.spouse_phone || f.spouse_email)) {
    f.spouse_name = "";
    f.spouse_tax_id = "";
    f.spouse_phone = "";
    f.spouse_email = "";
    fixes.push("Dados do cônjuge removidos (estado civil não é casado)");
  }
  if (f.spouse_tax_id) {
    const sd = digitsOnly(f.spouse_tax_id).slice(0, 11);
    f.spouse_tax_id = sd ? formatTaxId(sd) : "";
    const sv = validateTaxId(f.spouse_tax_id);
    if (sd.length === 11 && !sv.isValid) {
      f.spouse_tax_id = "";
      fixes.push("CPF do cônjuge inválido foi removido");
    }
  }
  if (f.spouse_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.spouse_email)) {
    f.spouse_email = "";
    fixes.push("E-mail do cônjuge inválido foi removido");
  }
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) {
    f.email = "";
    fixes.push("E-mail inválido foi removido");
  }

  if (f.broker_id && opts.validBrokerIds && opts.validBrokerIds.length > 0) {
    if (!opts.validBrokerIds.includes(f.broker_id)) {
      f.broker_id = "";
      fixes.push("Corretor selecionado não está mais disponível");
    }
  }

  return { form: f, fixes };
}

export function NewLeadDialog({ open, onOpenChange, returnFocus }: Props) {
  const { user, role } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [productSelected, setProductSelected] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [draftMeta, setDraftMeta] = useState<{ savedAt: number } | null>(null);
  const [hasPendingDraft, setHasPendingDraft] = useState(false);
  const [resumed, setResumed] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<Record<string, File[]>>({});
  const [createdLeadId, setCreatedLeadId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isAdminOrManager = role === "admin" || role === "gerente";

  const { data: brokers = [] } = useQuery({
    queryKey: ["brokers-select"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_lead_assignment_brokers");
      if (error) throw error;
      return data;
    },
    enabled: open,
  });

  const defaultBrokerId =
    brokers.find((broker) => broker.is_owned)?.id ?? (brokers.length === 1 ? brokers[0].id : "");

  const ltv = useMemo(() => {
    if (form.operation !== "cgi") return null;
    const pv = parseCurrency(form.property_value);
    const dc = parseCurrency(form.desired_credit);
    if (!pv || !dc || pv === 0) return null;
    return (dc / pv) * 100;
  }, [form.operation, form.property_value, form.desired_credit]);

  const ltvBadge = useMemo(() => {
    if (ltv == null) return null;
    if (ltv > 60)
      return {
        label: "LTV alto",
        tone: "bg-destructive/10 text-destructive border-destructive/20",
      };
    if (ltv > 50)
      return { label: "LTV moderado", tone: "bg-amber-500/10 text-amber-700 border-amber-500/20" };
    return {
      label: "LTV saudável",
      tone: "bg-emerald-500/10 text-emerald-700 border-emerald-500/20",
    };
  }, [ltv]);

  // ----- CPF/CNPJ -----
  const taxValidation = useMemo(() => validateTaxId(form.tax_id), [form.tax_id]);

  // Auto-seleciona PF/PJ conforme o tamanho do documento digitado
  useEffect(() => {
    if (taxValidation.kind === "unknown") return;
    const desired = taxValidation.kind === "CPF" ? "PF" : "PJ";
    if (form.client_type !== desired) {
      setForm((f) => ({ ...f, client_type: desired }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taxValidation.kind]);

  // Se o usuário colar um documento no campo nome, extrai pra tax_id
  const onChangeName = (raw: string) => {
    const digits = digitsOnly(raw);
    if (!form.tax_id && (digits.length === 11 || digits.length === 14)) {
      setForm((f) => ({
        ...f,
        client_name: raw.replace(/[\d./-]/g, "").trim(),
        tax_id: formatTaxId(digits),
        client_type: digits.length === 11 ? "PF" : "PJ",
      }));
      toast.message(
        digits.length === 11
          ? "CPF detectado e preenchido automaticamente"
          : "CNPJ detectado e preenchido automaticamente",
      );
      return;
    }
    setForm((f) => ({ ...f, client_name: raw }));
  };

  const onChangeTaxId = (raw: string) => {
    const digits = digitsOnly(raw).slice(0, 14);
    setForm((f) => ({ ...f, tax_id: formatTaxId(digits) }));
  };

  // Casado / União estável
  const isMarried = form.marital_status === "casado" || form.marital_status === "uniao_estavel";

  // CPF cônjuge
  const spouseTaxValidation = useMemo(
    () => validateTaxId(form.spouse_tax_id),
    [form.spouse_tax_id],
  );

  // Lookup ViaCEP
  const [cepLoading, setCepLoading] = useState(false);
  const lookupCep = async (cepRaw: string) => {
    const d = (cepRaw ?? "").replace(/\D/g, "");
    if (d.length !== 8) return;
    setCepLoading(true);
    try {
      const r = await fetch(`https://viacep.com.br/ws/${d}/json/`);
      const j: any = await r.json();
      if (j?.erro) {
        toast.error("CEP não encontrado");
        return;
      }
      setForm((f) => ({
        ...f,
        property_street: f.property_street || j.logradouro || "",
        property_neighborhood: f.property_neighborhood || j.bairro || "",
        property_city: f.property_city || j.localidade || "",
        property_state: f.property_state || (j.uf || "").toUpperCase(),
      }));
      toast.success("Endereço preenchido pelo CEP");
    } catch {
      toast.error("Falha ao consultar CEP");
    } finally {
      setCepLoading(false);
    }
  };

  // Quando estado civil deixa de ser casado/união, limpa cônjuge
  useEffect(() => {
    if (
      !isMarried &&
      (form.spouse_name || form.spouse_tax_id || form.spouse_phone || form.spouse_email)
    ) {
      setForm((f) => ({
        ...f,
        spouse_name: "",
        spouse_tax_id: "",
        spouse_phone: "",
        spouse_email: "",
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMarried]);

  const reset = () => {
    setForm(initialForm);
    setStep(1);
    setDraftMeta(null);
    setResumed(false);
    setHasPendingDraft(false);
    setPendingFiles({});
    setCreatedLeadId(null);
    setUploading(false);
    setProductSelected(false);
  };

  // Detecta rascunho ao abrir
  useEffect(() => {
    if (!open) return;
    const d = loadDraft(user?.id);
    if (d && isFormDirty(d.form)) {
      setHasPendingDraft(true);
      setDraftMeta({ savedAt: d.savedAt });
    } else {
      setHasPendingDraft(false);
    }
  }, [open, user?.id]);

  // Autosave debounced
  useEffect(() => {
    if (!open) return;
    if (createdLeadId) return; // lead já criado: não autossalvar mais
    if (!isFormDirty(form)) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const payload = { form, step, savedAt: Date.now() };
      saveDraft(user?.id, payload);
      setDraftMeta({ savedAt: payload.savedAt });
    }, 600);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [form, step, open, user?.id, createdLeadId]);

  const restoreDraft = () => {
    const d = loadDraft(user?.id);
    if (!d) return;
    const validIds = brokers.map((broker) => broker.id);
    const { form: clean, fixes } = sanitizeDraft(d.form, { validBrokerIds: validIds });
    setForm(clean);
    const safeStep = Math.min(Math.max(1, Number(d.step) || 1), STEPS.length);
    setStep(safeStep);
    setDraftMeta({ savedAt: d.savedAt });
    setResumed(true);
    setHasPendingDraft(false);
    setProductSelected(true);
    if (fixes.length === 0) {
      toast.success("Rascunho restaurado");
    } else {
      toast.success("Rascunho restaurado", {
        description: `Ajustes automáticos: ${fixes.join("; ")}.`,
      });
    }
    // Persiste a versão saneada para evitar restaurar sujo de novo
    saveDraft(user?.id, { form: clean, step: safeStep, savedAt: Date.now() });
  };
  const discardDraft = () => {
    clearDraft(user?.id);
    setHasPendingDraft(false);
    setDraftMeta(null);
    setResumed(false);
    setForm(initialForm);
    setStep(1);
    toast.message("Rascunho descartado");
  };
  const saveAndClose = () => {
    if (!isFormDirty(form)) {
      onOpenChange(false);
      return;
    }
    const payload = { form, step, savedAt: Date.now() };
    saveDraft(user?.id, payload);
    setDraftMeta({ savedAt: payload.savedAt });
    toast.success("Rascunho salvo. Você pode continuar depois.");
    onOpenChange(false);
  };

  const create = useMutation({
    mutationFn: async () => {
      const broker_id = form.broker_id || (isAdminOrManager ? null : defaultBrokerId);
      if (!isAdminOrManager && !broker_id) throw new Error("Selecione uma equipe autorizada.");
      const isMarried = form.marital_status === "casado" || form.marital_status === "uniao_estavel";
      const spouseTax = digitsOnly(form.spouse_tax_id).slice(0, 11);
      const spouseTaxValid = spouseTax.length === 11 && validateTaxId(form.spouse_tax_id).isValid;
      const operationData: Record<string, Record<string, string | number | boolean | null>> = {};
      for (const field of operationFields[form.operation]) {
        const value = form.operationFields[field.section + "." + field.key]?.trim();
        if (!value) continue;
        const numeric = field.type === "integer" ? Number(value) : null;
        if (numeric !== null && (!Number.isSafeInteger(numeric) || numeric < 0)) {
          throw new Error(`Confira o campo ${field.label}.`);
        }
        const section = (operationData[field.section] ??= {});
        section[field.key] =
          field.type === "money"
            ? parseCurrency(value)
            : field.type === "yesno"
              ? value === "yes"
              : (numeric ?? value);
      }
      const home = form.operation === "cgi";
      const payload = {
        client_name: form.client_name.trim(),
        phone: form.phone || null,
        email: form.email || null,
        city: form.city || null,
        client_type: form.client_type,
        tax_id: taxValidation.isValid ? taxValidation.digits : null,
        marital_status: form.marital_status || null,
        professional_situation: form.professional_situation || null,
        occupation: form.occupation || null,
        spouse_name: isMarried && form.spouse_name ? form.spouse_name.trim() : null,
        spouse_tax_id: isMarried && spouseTaxValid ? spouseTax : null,
        spouse_phone: isMarried && form.spouse_phone ? form.spouse_phone : null,
        spouse_email: isMarried && form.spouse_email ? form.spouse_email : null,
        property_type: home ? form.property_type || null : null,
        property_paid_off: home ? form.property_paid_off : null,
        property_remaining_balance:
          home && !form.property_paid_off ? parseCurrency(form.property_remaining_balance) : null,
        operation_type: form.operation,
        operation_data: operationData,
        credit_purpose: form.credit_purpose || null,
        property_cep: home
          ? form.property_cep
            ? form.property_cep.replace(/\D/g, "")
            : null
          : null,
        property_street: home ? form.property_street || null : null,
        property_number: home ? form.property_number || null : null,
        property_complement: home ? form.property_complement || null : null,
        property_neighborhood: home ? form.property_neighborhood || null : null,
        property_city: home ? form.property_city || null : null,
        property_state: home ? form.property_state || null : null,
        property_value: home
          ? parseCurrency(form.property_value)
          : form.operation === "real_estate_financing"
            ? parseCurrency(form.operationFields["financing.asset_value"] ?? "")
            : null,
        desired_credit: parseCurrency(form.desired_credit),
        monthly_income: parseCurrency(form.monthly_income),
        broker_id,
        status: "novo_lead" as const,
      };
      const { data, error } = await supabase.from("leads").insert(payload).select("id").single();
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      toast.success("Lead criado com sucesso");
      qc.invalidateQueries({ queryKey: ["leads-list"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      clearDraft(user?.id);
      setCreatedLeadId(data.id);
      setStep(4);
    },
    onError: (e: any) => toast.error(e.message ?? "Erro ao criar lead"),
  });

  // ---- Upload de documentos (após criar o lead) ----
  const sanitize = (n: string) => n.replace(/[^\w.\-]+/g, "_");

  // Categorias visíveis conforme o perfil do lead atual
  const visibleDocCategories = useMemo<DocCategory[]>(() => {
    return DOC_CATEGORIES_BASE.filter((c) => {
      if (c.section === "imovel" && form.operation !== "cgi") return false;
      if (c.forClientType && c.forClientType !== "both") {
        if (c.forClientType !== form.client_type) return false;
      }
      if (c.conditional === "spouse" && !isMarried) return false;
      if (c.conditional === "not_paid_off" && form.property_paid_off) return false;
      return true;
    });
  }, [form.client_type, form.operation, form.property_paid_off, isMarried]);

  const totalPendingFiles = useMemo(
    () => Object.values(pendingFiles).reduce((acc, arr) => acc + arr.length, 0),
    [pendingFiles],
  );

  const addFilesToCategory = (categoryKey: string, files: FileList | File[] | null) => {
    if (!files) return;
    const arr = Array.from(files).filter(Boolean);
    if (!arr.length) return;
    setPendingFiles((prev) => {
      const current = prev[categoryKey] ?? [];
      const seen = new Set(current.map((f) => `${f.name}::${f.size}`));
      const merged = [...current];
      for (const f of arr) {
        const k = `${f.name}::${f.size}`;
        if (!seen.has(k)) {
          merged.push(f);
          seen.add(k);
        }
      }
      return { ...prev, [categoryKey]: merged };
    });
  };

  const removeFileFromCategory = (categoryKey: string, idx: number) => {
    setPendingFiles((prev) => {
      const current = prev[categoryKey] ?? [];
      const next = current.filter((_, i) => i !== idx);
      const copy = { ...prev };
      if (next.length === 0) delete copy[categoryKey];
      else copy[categoryKey] = next;
      return copy;
    });
  };

  async function uploadOneToLead(leadId: string, file: File, docName: string) {
    const path = `${leadId}/${Date.now()}-${sanitize(file.name)}`;
    const { error: upErr } = await supabase.storage
      .from("lead-documents")
      .upload(path, file, { cacheControl: "0", upsert: false });
    if (upErr) throw upErr;
    const { error: registrationError } = await supabase.rpc("register_lead_document_version", {
      _lead_id: leadId,
      _doc_name: docName,
      _file_path: path,
      _original_filename: file.name,
      _size_bytes: file.size,
      _mime_type: file.type || undefined,
    });
    if (registrationError) throw registrationError;
  }

  const finishAndGo = async (skipUpload = false) => {
    if (!createdLeadId) return;
    if (!skipUpload && totalPendingFiles > 0) {
      setUploading(true);
      let ok = 0;
      try {
        for (const cat of visibleDocCategories) {
          const files = pendingFiles[cat.key] ?? [];
          for (const f of files) {
            try {
              await uploadOneToLead(createdLeadId, f, cat.label);
              ok++;
            } catch (e: any) {
              toast.error(`Falha em ${f.name}`, { description: e.message });
            }
          }
        }
        if (ok > 0) toast.success(`${ok} documento(s) enviado(s)`);
      } finally {
        setUploading(false);
      }
    }
    const id = createdLeadId;
    onOpenChange(false);
    reset();
    navigate({ to: "/leads/$id", params: { id } });
  };

  // Bloqueia avanço se documento foi preenchido mas é inválido
  const taxIdOk = !form.tax_id || taxValidation.isValid;
  // Cônjuge: se preencheu CPF, precisa ser válido
  const spouseTaxIdOk = !form.spouse_tax_id || spouseTaxValidation.isValid;
  const canNextStep1 = form.client_name.trim().length >= 3 && taxIdOk && spouseTaxIdOk;
  const canSubmit = canNextStep1 && !create.isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && uploading) return; // não fechar no meio do upload
        if (!o && createdLeadId) {
          // já criou: ao fechar manualmente, vai pra ficha
          const id = createdLeadId;
          onOpenChange(false);
          reset();
          navigate({ to: "/leads/$id", params: { id } });
          return;
        }
        if (!o && !createdLeadId && isFormDirty(form)) {
          const payload = { form, step, savedAt: Date.now() };
          saveDraft(user?.id, payload);
        }
        onOpenChange(o);
      }}
    >
      <DialogContent
        className="flex max-w-2xl flex-col gap-0 overflow-y-auto p-0 sm:p-0"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus();
        }}
      >
        {/* Header */}
        <div className="shrink-0 px-3 pt-3 pb-2 sm:px-6 sm:pt-6 sm:pb-4 border-b border-border/60 bg-gradient-to-b from-muted/30 to-transparent">
          <DialogHeader className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-gold/15 border border-gold/30 flex items-center justify-center">
                  <Sparkles className="h-4 w-4 text-gold-foreground" />
                </div>
                <div>
                  <DialogTitle className="text-xl tracking-tight">Novo lead</DialogTitle>
                  <DialogDescription className="text-xs">
                    {resumed
                      ? "Continuando rascunho salvo."
                      : "Cadastre um cliente em poucos passos."}
                  </DialogDescription>
                </div>
              </div>
              {draftMeta && (
                <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] text-muted-foreground bg-muted/60 border border-border rounded-full px-2.5 py-1">
                  <Save className="h-3 w-3" /> Salvo {timeAgo(draftMeta.savedAt)}
                </span>
              )}
            </div>
          </DialogHeader>

          {/* Banner de retomada de rascunho */}
          {hasPendingDraft && draftMeta && (
            <div className="mt-4 rounded-lg border border-gold/40 bg-gold/10 px-3 py-2.5 flex items-center gap-3 animate-in fade-in-50 slide-in-from-top-1">
              <div className="h-8 w-8 rounded-md bg-gold/25 flex items-center justify-center shrink-0">
                <FileClock className="h-4 w-4 text-gold-foreground" strokeWidth={1.75} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium leading-tight">
                  Você tem um cadastro em andamento
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Salvo {timeAgo(draftMeta.savedAt)} — deseja continuar de onde parou?
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 px-2 text-muted-foreground hover:text-destructive"
                  onClick={discardDraft}
                >
                  <Trash2 className="h-3.5 w-3.5 mr-1" /> Descartar
                </Button>
                <Button
                  size="sm"
                  className="h-8 bg-gold text-gold-foreground hover:bg-gold/90"
                  onClick={restoreDraft}
                >
                  Continuar
                </Button>
              </div>
            </div>
          )}

          {/* Stepper */}
          {productSelected && (
            <div className="mt-5 flex items-center gap-2">
              {STEPS.map((s, i) => {
                const Icon = s.icon;
                const active = step === s.id;
                const done = step > s.id;
                return (
                  <div key={s.id} className="flex items-center gap-2 flex-1">
                    <div
                      className={cn(
                        "h-8 w-8 shrink-0 rounded-full flex items-center justify-center border transition-all",
                        done && "bg-gold/20 border-gold text-gold-foreground",
                        active && "bg-foreground text-background border-foreground shadow-elegant",
                        !active && !done && "bg-background border-border text-muted-foreground",
                      )}
                    >
                      {done ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        <Icon className="h-4 w-4" strokeWidth={1.75} />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          "text-xs font-medium truncate",
                          active ? "text-foreground" : "text-muted-foreground",
                        )}
                      >
                        {s.label}
                      </p>
                      <p className="text-[10px] text-muted-foreground truncate hidden sm:block">
                        {s.desc}
                      </p>
                    </div>
                    {i < STEPS.length - 1 && (
                      <div
                        className={cn(
                          "h-px flex-1 transition-colors",
                          done ? "bg-gold/60" : "bg-border",
                        )}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Product gate */}
        {!productSelected && (
          <div className="px-6 py-8">
            <div className="text-center mb-6">
              <h3 className="text-lg font-semibold tracking-tight">
                Qual produto deseja oferecer?
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Selecione a modalidade do empréstimo antes de cadastrar o cliente.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl mx-auto">
              {Object.entries(leadProducts).map(([key, label]) => (
                <Button
                  key={key}
                  type="button"
                  variant="outline"
                  className="h-auto min-h-10 whitespace-normal"
                  onClick={() => {
                    const operation = leadOperation(key);
                    if (!operation) return;
                    setForm((previous) => ({
                      ...previous,
                      operation,
                      operationFields:
                        previous.operation === operation ? previous.operationFields : {},
                    }));
                    setProductSelected(true);
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
        )}

        {productSelected && (
          <>
            {/* Body */}
            <div className="min-h-24 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-6 sm:py-6">
              {step === 1 && (
                <div className="space-y-5 animate-in fade-in-50 duration-200">
                  {/* Tipo PF/PJ – cards */}
                  <div>
                    <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                      Tipo de cliente
                    </Label>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {[
                        { v: "PF", label: "Pessoa Física", icon: User },
                        { v: "PJ", label: "Pessoa Jurídica", icon: Building2 },
                      ].map((opt) => {
                        const Icon = opt.icon;
                        const active = form.client_type === opt.v;
                        return (
                          <button
                            type="button"
                            key={opt.v}
                            onClick={() => setForm({ ...form, client_type: opt.v as "PF" | "PJ" })}
                            className={cn(
                              "flex items-center gap-3 rounded-lg border p-3 text-left transition-all hover:bg-muted/40",
                              active ? "border-gold bg-gold/10 shadow-gold" : "border-border",
                            )}
                          >
                            <div
                              className={cn(
                                "h-9 w-9 rounded-md flex items-center justify-center",
                                active ? "bg-gold/20" : "bg-muted",
                              )}
                            >
                              <Icon className="h-4 w-4" strokeWidth={1.75} />
                            </div>
                            <div>
                              <p className="text-sm font-medium">{opt.label}</p>
                              <p className="text-[11px] text-muted-foreground">
                                {opt.v === "PF" ? "CPF e renda pessoal" : "CNPJ e faturamento"}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <Field label="Nome completo" required icon={User}>
                    <Input
                      autoFocus
                      placeholder={
                        form.client_type === "PF"
                          ? "Ex.: Mariana Almeida"
                          : "Ex.: Almeida Construtora LTDA"
                      }
                      value={form.client_name}
                      onChange={(e) => onChangeName(e.target.value)}
                    />
                  </Field>

                  <Field
                    label={
                      taxValidation.kind === "CNPJ"
                        ? "CNPJ"
                        : taxValidation.kind === "CPF"
                          ? "CPF"
                          : "CPF / CNPJ"
                    }
                    icon={IdCard}
                    hint="Detecta PF ou PJ automaticamente"
                  >
                    <div className="relative">
                      <Input
                        inputMode="numeric"
                        placeholder="000.000.000-00 ou 00.000.000/0000-00"
                        value={form.tax_id}
                        onChange={(e) => onChangeTaxId(e.target.value)}
                        maxLength={18}
                        aria-invalid={taxValidation.isComplete && !taxValidation.isValid}
                        className={cn(
                          "pr-9 tabular-nums",
                          taxValidation.isComplete &&
                            !taxValidation.isValid &&
                            "border-destructive focus-visible:ring-destructive/40",
                          taxValidation.isValid &&
                            "border-emerald-500/60 focus-visible:ring-emerald-500/30",
                        )}
                      />
                      {taxValidation.isComplete && taxValidation.isValid && (
                        <CheckCircle2 className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-600" />
                      )}
                      {taxValidation.isComplete && !taxValidation.isValid && (
                        <AlertCircle className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-destructive" />
                      )}
                    </div>
                    {form.tax_id && taxValidation.message && (
                      <p
                        className={cn(
                          "mt-1 text-[11px] flex items-center gap-1",
                          taxValidation.isComplete ? "text-destructive" : "text-muted-foreground",
                        )}
                      >
                        <AlertCircle className="h-3 w-3" /> {taxValidation.message}
                      </p>
                    )}
                    {taxValidation.isValid && (
                      <p className="mt-1 text-[11px] text-emerald-700 flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3" /> {taxValidation.kind} válido — tipo{" "}
                        {taxValidation.kind === "CPF" ? "Pessoa Física" : "Pessoa Jurídica"}{" "}
                        selecionado.
                      </p>
                    )}
                  </Field>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Telefone / WhatsApp" icon={Phone}>
                      <Input
                        inputMode="tel"
                        placeholder="(11) 91234-5678"
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: formatPhone(e.target.value) })}
                      />
                    </Field>
                    <Field label="E-mail" icon={Mail}>
                      <Input
                        type="email"
                        placeholder="cliente@email.com"
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                      />
                    </Field>
                  </div>

                  <Field label="Cidade do cliente" icon={MapPin}>
                    <Input
                      placeholder="Recife / PE"
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                    />
                  </Field>

                  {/* Estado civil */}
                  {form.client_type === "PF" && (
                    <Field label="Estado civil" icon={Heart}>
                      <Select
                        value={form.marital_status}
                        onValueChange={(v) => setForm({ ...form, marital_status: v as any })}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Selecione..." />
                        </SelectTrigger>
                        <SelectContent>
                          {MARITAL_OPTIONS.map((m) => (
                            <SelectItem key={m.v} value={m.v}>
                              {m.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  )}

                  {/* Bloco do cônjuge */}
                  {form.client_type === "PF" && isMarried && (
                    <div className="rounded-xl border border-gold/30 bg-gold/5 p-4 space-y-4 animate-in fade-in-50 slide-in-from-top-1">
                      <div className="flex items-center gap-2">
                        <div className="h-7 w-7 rounded-md bg-gold/20 flex items-center justify-center">
                          <Heart className="h-3.5 w-3.5 text-gold-foreground" strokeWidth={1.75} />
                        </div>
                        <div>
                          <p className="text-sm font-semibold leading-tight">Dados do(a) cônjuge</p>
                          <p className="text-[11px] text-muted-foreground">
                            Necessário para análise — documentos do(a) cônjuge serão exigidos no
                            checklist.
                          </p>
                        </div>
                      </div>

                      <Field label="Nome completo do(a) cônjuge" icon={User}>
                        <Input
                          placeholder="Ex.: Ana Souza"
                          value={form.spouse_name}
                          onChange={(e) => setForm({ ...form, spouse_name: e.target.value })}
                        />
                      </Field>

                      <Field label="CPF do(a) cônjuge" icon={IdCard}>
                        <div className="relative">
                          <Input
                            inputMode="numeric"
                            placeholder="000.000.000-00"
                            value={form.spouse_tax_id}
                            onChange={(e) => {
                              const d = digitsOnly(e.target.value).slice(0, 11);
                              setForm({ ...form, spouse_tax_id: d ? formatTaxId(d) : "" });
                            }}
                            maxLength={14}
                            className={cn(
                              "pr-9 tabular-nums",
                              spouseTaxValidation.isComplete &&
                                !spouseTaxValidation.isValid &&
                                "border-destructive focus-visible:ring-destructive/40",
                              spouseTaxValidation.isValid &&
                                spouseTaxValidation.kind === "CPF" &&
                                "border-emerald-500/60 focus-visible:ring-emerald-500/30",
                            )}
                          />
                          {spouseTaxValidation.isComplete && spouseTaxValidation.isValid && (
                            <CheckCircle2 className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-600" />
                          )}
                          {spouseTaxValidation.isComplete && !spouseTaxValidation.isValid && (
                            <AlertCircle className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-destructive" />
                          )}
                        </div>
                        {form.spouse_tax_id && spouseTaxValidation.message && (
                          <p
                            className={cn(
                              "mt-1 text-[11px] flex items-center gap-1",
                              spouseTaxValidation.isComplete
                                ? "text-destructive"
                                : "text-muted-foreground",
                            )}
                          >
                            <AlertCircle className="h-3 w-3" /> {spouseTaxValidation.message}
                          </p>
                        )}
                      </Field>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Field label="Telefone do(a) cônjuge" icon={Phone}>
                          <Input
                            inputMode="tel"
                            placeholder="(11) 91234-5678"
                            value={form.spouse_phone}
                            onChange={(e) =>
                              setForm({ ...form, spouse_phone: formatPhone(e.target.value) })
                            }
                          />
                        </Field>
                        <Field label="E-mail do(a) cônjuge" icon={Mail}>
                          <Input
                            type="email"
                            placeholder="conjuge@email.com"
                            value={form.spouse_email}
                            onChange={(e) => setForm({ ...form, spouse_email: e.target.value })}
                          />
                        </Field>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {step === 2 && (
                <div className="space-y-5 animate-in fade-in-50 duration-200">
                  {/* Resumo do produto escolhido */}
                  <div className="rounded-lg border border-gold/30 bg-gold/5 px-3 py-2 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-3.5 w-3.5 text-gold-text" />
                      <span className="text-xs">
                        <strong>Produto:</strong> {leadProducts[form.operation]}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="text-[11px] text-muted-foreground hover:text-foreground underline underline-offset-2"
                      onClick={() => setProductSelected(false)}
                    >
                      alterar
                    </button>
                  </div>

                  {form.operation !== "cgi" ? (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Label className="grid gap-2">
                        Crédito solicitado
                        <Input
                          inputMode="numeric"
                          value={form.desired_credit}
                          onChange={(event) =>
                            setForm({ ...form, desired_credit: formatCurrency(event.target.value) })
                          }
                        />
                      </Label>
                      {operationFields[form.operation].map((field) => {
                        const name = field.section + "." + field.key;
                        const value = form.operationFields[name] ?? "";
                        const update = (next: string) =>
                          setForm((current) => ({
                            ...current,
                            operationFields: { ...current.operationFields, [name]: next },
                          }));
                        const options =
                          field.type === "yesno" ? { yes: "Sim", no: "Não" } : field.options;
                        return (
                          <Label key={name} className="grid gap-2">
                            {field.label}
                            {options ? (
                              <select
                                className="min-h-10 rounded-md border bg-background px-3"
                                value={value}
                                onChange={(event) => update(event.target.value)}
                              >
                                <option value="">Selecione</option>
                                {Object.entries(options).map(([option, label]) => (
                                  <option key={option} value={option}>
                                    {label}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <Input
                                value={value}
                                maxLength={120}
                                inputMode={
                                  field.type === "money" || field.type === "integer"
                                    ? "numeric"
                                    : "text"
                                }
                                onChange={(event) =>
                                  update(
                                    field.type === "money"
                                      ? formatCurrency(event.target.value)
                                      : event.target.value,
                                  )
                                }
                              />
                            )}
                          </Label>
                        );
                      })}
                    </div>
                  ) : (
                    <>
                      {/* Situação profissional */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Field label="Situação profissional" icon={Briefcase}>
                          <Select
                            value={form.professional_situation}
                            onValueChange={(v) => setForm({ ...form, professional_situation: v })}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Selecione..." />
                            </SelectTrigger>
                            <SelectContent>
                              {PROFESSIONAL_SITUATIONS.map((p) => (
                                <SelectItem key={p.v} value={p.v}>
                                  {p.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="Profissão / Ocupação" icon={Briefcase}>
                          <Input
                            placeholder="Ex.: Engenheiro civil"
                            value={form.occupation}
                            onChange={(e) => setForm({ ...form, occupation: e.target.value })}
                          />
                        </Field>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Field
                          label="Renda mensal"
                          icon={TrendingUp}
                          hint={
                            form.client_type === "PJ" ? "Faturamento médio" : "Renda do titular"
                          }
                        >
                          <Input
                            inputMode="numeric"
                            placeholder="R$ 0,00"
                            value={form.monthly_income}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) =>
                              setForm({ ...form, monthly_income: formatCurrency(e.target.value) })
                            }
                          />
                        </Field>
                        <Field
                          label="Finalidade do crédito"
                          icon={Wallet}
                          hint="Para qual objetivo o cliente vai usar"
                        >
                          <Select
                            value={form.credit_purpose}
                            onValueChange={(v) => setForm({ ...form, credit_purpose: v })}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Selecione..." />
                            </SelectTrigger>
                            <SelectContent>
                              {CREDIT_PURPOSES.map((o) => (
                                <SelectItem key={o.v} value={o.v}>
                                  {o.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                      </div>

                      {/* Bloco do imóvel */}
                      <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-4">
                        <div className="flex items-center gap-2">
                          <div className="h-7 w-7 rounded-md bg-foreground/5 flex items-center justify-center">
                            <Home className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </div>
                          <div>
                            <p className="text-sm font-semibold leading-tight">
                              Imóvel em garantia
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              Dados do imóvel que será dado como garantia da operação
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <Field label="Tipo do imóvel" icon={Home}>
                            <Select
                              value={form.property_type}
                              onValueChange={(v) => setForm({ ...form, property_type: v })}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Selecione..." />
                              </SelectTrigger>
                              <SelectContent>
                                {PROPERTY_TYPES.map((t) => (
                                  <SelectItem key={t} value={t}>
                                    {t}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </Field>
                          <Field label="Situação do imóvel" icon={IdCard}>
                            <Select
                              value={form.property_paid_off ? "quitado" : "alienado"}
                              onValueChange={(v) =>
                                setForm({ ...form, property_paid_off: v === "quitado" })
                              }
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="quitado">Quitado</SelectItem>
                                <SelectItem value="alienado">Alienado / Financiado</SelectItem>
                              </SelectContent>
                            </Select>
                          </Field>
                        </div>

                        {/* Saldo devedor — só aparece se não for quitado */}
                        {!form.property_paid_off && (
                          <Field
                            label="Saldo devedor restante"
                            icon={Wallet}
                            hint="Valor que ainda falta pagar do imóvel"
                          >
                            <Input
                              inputMode="numeric"
                              placeholder="R$ 0,00"
                              value={form.property_remaining_balance}
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  property_remaining_balance: formatCurrency(e.target.value),
                                })
                              }
                            />
                          </Field>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <Field label="Valor do imóvel" icon={Home} hint="Garantia">
                            <Input
                              inputMode="numeric"
                              placeholder="R$ 0,00"
                              value={form.property_value}
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) =>
                                setForm({ ...form, property_value: formatCurrency(e.target.value) })
                              }
                            />
                          </Field>
                          <Field label="Crédito desejado" icon={Wallet} hint="Valor solicitado">
                            <Input
                              inputMode="numeric"
                              placeholder="R$ 0,00"
                              value={form.desired_credit}
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) =>
                                setForm({ ...form, desired_credit: formatCurrency(e.target.value) })
                              }
                            />
                          </Field>
                        </div>

                        {/* Endereço do imóvel */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <Field
                            label="CEP do imóvel"
                            icon={MapPinned}
                            hint="Auto-preenche endereço"
                          >
                            <div className="relative">
                              <Input
                                inputMode="numeric"
                                placeholder="00000-000"
                                value={form.property_cep}
                                maxLength={9}
                                onChange={(e) => {
                                  const cep = formatCEP(e.target.value);
                                  setForm({ ...form, property_cep: cep });
                                  if (cep.replace(/\D/g, "").length === 8) lookupCep(cep);
                                }}
                                onBlur={(e) => {
                                  if (e.target.value.replace(/\D/g, "").length === 8)
                                    lookupCep(e.target.value);
                                }}
                                className="pr-9"
                              />
                              {cepLoading && (
                                <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
                              )}
                            </div>
                          </Field>
                          <Field label="Logradouro" icon={MapPin}>
                            <Input
                              placeholder="Rua / Avenida"
                              value={form.property_street}
                              onChange={(e) =>
                                setForm({ ...form, property_street: e.target.value })
                              }
                            />
                          </Field>
                          <Field label="Número">
                            <Input
                              placeholder="123"
                              value={form.property_number}
                              onChange={(e) =>
                                setForm({ ...form, property_number: e.target.value })
                              }
                            />
                          </Field>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <Field label="Complemento">
                            <Input
                              placeholder="Apto, bloco, sala..."
                              value={form.property_complement}
                              onChange={(e) =>
                                setForm({ ...form, property_complement: e.target.value })
                              }
                            />
                          </Field>
                          <Field label="Bairro">
                            <Input
                              placeholder="Centro"
                              value={form.property_neighborhood}
                              onChange={(e) =>
                                setForm({ ...form, property_neighborhood: e.target.value })
                              }
                            />
                          </Field>
                        </div>

                        <div className="grid grid-cols-[1fr_120px] gap-4">
                          <Field label="Cidade do imóvel">
                            <Input
                              placeholder="Recife"
                              value={form.property_city}
                              onChange={(e) => setForm({ ...form, property_city: e.target.value })}
                            />
                          </Field>
                          <Field label="UF">
                            <Select
                              value={form.property_state}
                              onValueChange={(v) => setForm({ ...form, property_state: v })}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="UF" />
                              </SelectTrigger>
                              <SelectContent className="max-h-72">
                                {UF_LIST.map((uf) => (
                                  <SelectItem key={uf} value={uf}>
                                    {uf}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </Field>
                        </div>
                      </div>

                      {/* LTV preview */}
                      {ltv != null && (
                        <div className="rounded-lg border border-border bg-muted/30 p-4 flex items-center justify-between">
                          <div>
                            <p className="text-xs uppercase tracking-wider text-muted-foreground">
                              LTV estimado
                            </p>
                            <p className="text-2xl font-semibold tabular-nums mt-1">
                              {ltv.toFixed(1)}%
                            </p>
                            <p className="text-[11px] text-muted-foreground mt-1">
                              Crédito ÷ valor do imóvel
                            </p>
                          </div>
                          {ltvBadge && (
                            <span
                              className={cn(
                                "text-xs px-2.5 py-1 rounded-full border font-medium",
                                ltvBadge.tone,
                              )}
                            >
                              {ltvBadge.label}
                            </span>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {step === 3 && (
                <div className="space-y-5 animate-in fade-in-50 duration-200">
                  {isAdminOrManager || brokers.length > 1 ? (
                    <Field
                      label={isAdminOrManager ? "Atribuir ao corretor" : "Equipe"}
                      icon={UserCheck}
                      hint={isAdminOrManager ? "Opcional — pode atribuir depois" : undefined}
                    >
                      <Select
                        value={form.broker_id || (isAdminOrManager ? "" : defaultBrokerId)}
                        onValueChange={(v) => setForm({ ...form, broker_id: v })}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Selecione um corretor..." />
                        </SelectTrigger>
                        <SelectContent>
                          {brokers.map((b) => (
                            <SelectItem key={b.id} value={b.id}>
                              {b.full_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  ) : (
                    <div className="rounded-lg border border-gold/30 bg-gold/5 p-3 text-sm flex items-start gap-2">
                      <UserCheck
                        className="h-4 w-4 text-gold-foreground mt-0.5 shrink-0"
                        strokeWidth={1.75}
                      />
                      <p className="text-muted-foreground">
                        {defaultBrokerId
                          ? `O lead será atribuído a ${brokers.find((broker) => broker.id === defaultBrokerId)?.full_name}.`
                          : "Nenhuma equipe disponível para atribuição."}
                      </p>
                    </div>
                  )}

                  {/* Resumo */}
                  <div className="rounded-xl border border-border bg-card overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-border bg-muted/30 text-xs uppercase tracking-wider text-muted-foreground">
                      Resumo
                    </div>
                    <dl className="divide-y divide-border/60">
                      <Row label="Cliente" value={form.client_name || "—"} />
                      <Row
                        label="Tipo"
                        value={form.client_type === "PF" ? "Pessoa Física" : "Pessoa Jurídica"}
                      />
                      {form.tax_id && (
                        <Row
                          label={taxValidation.kind === "CNPJ" ? "CNPJ" : "CPF"}
                          value={form.tax_id}
                        />
                      )}
                      {form.phone && <Row label="Telefone" value={form.phone} />}
                      {form.email && <Row label="E-mail" value={form.email} />}
                      {form.city && <Row label="Cidade" value={form.city} />}
                      {form.marital_status && (
                        <Row
                          label="Estado civil"
                          value={
                            MARITAL_OPTIONS.find((m) => m.v === form.marital_status)?.label ??
                            form.marital_status
                          }
                        />
                      )}
                      {isMarried && form.spouse_name && (
                        <Row label="Cônjuge" value={form.spouse_name} />
                      )}
                      {isMarried && form.spouse_tax_id && (
                        <Row label="CPF cônjuge" value={form.spouse_tax_id} />
                      )}
                      {form.professional_situation && (
                        <Row
                          label="Situação profissional"
                          value={
                            PROFESSIONAL_SITUATIONS.find((p) => p.v === form.professional_situation)
                              ?.label ?? form.professional_situation
                          }
                        />
                      )}
                      {form.occupation && <Row label="Ocupação" value={form.occupation} />}
                      {form.credit_purpose && (
                        <Row
                          label="Finalidade"
                          value={
                            CREDIT_PURPOSES.find((o) => o.v === form.credit_purpose)?.label ??
                            form.credit_purpose
                          }
                        />
                      )}
                      {form.property_type && (
                        <Row label="Tipo do imóvel" value={form.property_type} />
                      )}
                      <Row
                        label="Situação imóvel"
                        value={form.property_paid_off ? "Quitado" : "Alienado / Financiado"}
                      />
                      {!form.property_paid_off &&
                        !isCurrencyEmpty(form.property_remaining_balance) && (
                          <Row label="Saldo devedor" value={form.property_remaining_balance} />
                        )}
                      {form.property_cep && <Row label="CEP imóvel" value={form.property_cep} />}
                      {(form.property_street || form.property_number) && (
                        <Row
                          label="Endereço"
                          value={[form.property_street, form.property_number]
                            .filter(Boolean)
                            .join(", ")}
                        />
                      )}
                      {(form.property_city || form.property_state) && (
                        <Row
                          label="Cidade imóvel"
                          value={[form.property_city, form.property_state]
                            .filter(Boolean)
                            .join(" / ")}
                        />
                      )}
                      {!isCurrencyEmpty(form.property_value) && (
                        <Row label="Imóvel" value={form.property_value} />
                      )}
                      {!isCurrencyEmpty(form.desired_credit) && (
                        <Row label="Crédito" value={form.desired_credit} />
                      )}
                      {!isCurrencyEmpty(form.monthly_income) && (
                        <Row label="Renda" value={form.monthly_income} />
                      )}
                      {ltv != null && <Row label="LTV" value={`${ltv.toFixed(1)}%`} />}
                    </dl>
                  </div>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-4 animate-in fade-in-50 duration-200">
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                    <div className="text-sm">
                      <p className="font-medium leading-tight">Lead criado com sucesso</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Agora você pode anexar documentos do cliente. Esse passo é opcional — você
                        poderá enviar mais arquivos depois na ficha do lead.
                      </p>
                    </div>
                  </div>

                  {role === "admin" && createdLeadId && (
                    <NextcloudLeadFolder lead={createdLeadId} />
                  )}

                  {/* Checklist por categoria — agrupada por setor */}
                  {(() => {
                    const titularName = (form.client_name || "").trim();
                    const spouseName = (form.spouse_name || "").trim();
                    const sectionMeta: Record<
                      DocSection,
                      { title: string; subtitle: string; icon: any }
                    > = {
                      titular: {
                        title: titularName
                          ? `Documentos de ${titularName}`
                          : form.client_type === "PJ"
                            ? "Documentos do responsável"
                            : "Documentos do titular",
                        subtitle: "Identificação e renda do titular da operação",
                        icon: User,
                      },
                      conjuge: {
                        title: spouseName
                          ? `Documentos de ${spouseName} (cônjuge)`
                          : "Documentos do(a) cônjuge",
                        subtitle: "Necessários por causa do regime de casamento",
                        icon: Heart,
                      },
                      imovel: {
                        title: "Documentos do imóvel",
                        subtitle: "Comprovações da garantia oferecida",
                        icon: Home,
                      },
                      empresa: {
                        title: "Documentos da empresa",
                        subtitle: "Documentação societária e financeira (PJ)",
                        icon: Building2,
                      },
                    };
                    const order: DocSection[] = ["titular", "conjuge", "imovel", "empresa"];
                    const grouped = order
                      .map((sec) => ({
                        sec,
                        items: visibleDocCategories.filter((c) => c.section === sec),
                      }))
                      .filter((g) => g.items.length > 0);

                    return (
                      <div className="space-y-6">
                        {grouped.map(({ sec, items }) => {
                          const meta = sectionMeta[sec];
                          const Icon = meta.icon;
                          const sentCount = items.filter(
                            (c) => (pendingFiles[c.key] ?? []).length > 0,
                          ).length;
                          return (
                            <section key={sec} className="space-y-3">
                              <div className="flex items-center gap-3">
                                <div className="h-9 w-9 rounded-lg bg-gold/15 flex items-center justify-center shrink-0">
                                  <Icon className="h-4 w-4 text-gold-text" strokeWidth={2} />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <h4 className="text-sm font-semibold leading-tight">
                                    {meta.title}
                                  </h4>
                                  <p className="text-[11px] text-muted-foreground mt-0.5">
                                    {meta.subtitle}
                                  </p>
                                </div>
                                <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                                  {sentCount}/{items.length}
                                </span>
                              </div>

                              <div className="space-y-2 pl-1">
                                {items.map((cat) => {
                                  const files = pendingFiles[cat.key] ?? [];
                                  const hasFiles = files.length > 0;
                                  return (
                                    <div
                                      key={cat.key}
                                      className={cn(
                                        "rounded-xl border bg-card overflow-hidden transition-colors",
                                        hasFiles ? "border-emerald-500/40" : "border-border",
                                      )}
                                    >
                                      <div className="px-4 py-3 flex items-center gap-3">
                                        <div
                                          className={cn(
                                            "h-8 w-8 rounded-md flex items-center justify-center shrink-0",
                                            hasFiles ? "bg-emerald-500/15" : "bg-muted",
                                          )}
                                        >
                                          {hasFiles ? (
                                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                          ) : (
                                            <Paperclip
                                              className="h-4 w-4 text-muted-foreground"
                                              strokeWidth={1.75}
                                            />
                                          )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                          <p className="text-sm font-medium leading-tight">
                                            {cat.label}
                                          </p>
                                          {cat.hint && (
                                            <p className="text-[11px] text-muted-foreground mt-0.5">
                                              {cat.hint}
                                            </p>
                                          )}
                                        </div>
                                        <Button
                                          variant="outline"
                                          size="sm"
                                          disabled={uploading}
                                          onClick={() => fileInputRefs.current[cat.key]?.click()}
                                          className="shrink-0"
                                        >
                                          <FileUp className="h-3.5 w-3.5 mr-1" />
                                          {hasFiles ? "Adicionar" : "Anexar"}
                                        </Button>
                                        <input
                                          ref={(el) => {
                                            fileInputRefs.current[cat.key] = el;
                                          }}
                                          type="file"
                                          multiple
                                          className="hidden"
                                          onChange={(e) => {
                                            addFilesToCategory(cat.key, e.target.files);
                                            const ref = fileInputRefs.current[cat.key];
                                            if (ref) ref.value = "";
                                          }}
                                        />
                                      </div>
                                      {hasFiles && (
                                        <ul className="divide-y divide-border/60 border-t border-border/60 bg-muted/20">
                                          {files.map((f, i) => (
                                            <li
                                              key={`${cat.key}-${f.name}-${i}`}
                                              className="px-4 py-2 flex items-center gap-3 text-sm"
                                            >
                                              <Paperclip className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                              <div className="min-w-0 flex-1">
                                                <p className="truncate font-medium">{f.name}</p>
                                                <p className="text-[11px] text-muted-foreground">
                                                  {(f.size / 1024).toFixed(1)} KB
                                                </p>
                                              </div>
                                              <Button
                                                variant="ghost"
                                                size="sm"
                                                className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                                                disabled={uploading}
                                                onClick={() => removeFileFromCategory(cat.key, i)}
                                                title="Remover da lista"
                                              >
                                                <X className="h-4 w-4" />
                                              </Button>
                                            </li>
                                          ))}
                                        </ul>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </section>
                          );
                        })}
                      </div>
                    );
                  })()}

                  {totalPendingFiles > 0 && (
                    <div className="rounded-lg border border-gold/30 bg-gold/5 px-3 py-2 text-xs text-muted-foreground">
                      <strong className="text-foreground">{totalPendingFiles}</strong> arquivo(s)
                      prontos para envio em{" "}
                      <strong className="text-foreground">
                        {Object.keys(pendingFiles).length}
                      </strong>{" "}
                      categoria(s).
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <DialogFooter className="shrink-0 justify-between gap-2 border-t border-border/60 bg-background px-3 py-2 sm:px-6 sm:py-4 [&_button]:whitespace-normal">
              <div className="flex flex-wrap items-center gap-1.5">
                {step > 1 && step < 4 && (
                  <Button variant="ghost" size="sm" onClick={() => setStep(step - 1)}>
                    <ArrowLeft className="h-4 w-4 mr-1" /> Voltar
                  </Button>
                )}
                {step < 4 && (isFormDirty(form) || draftMeta) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={discardDraft}
                    className="text-muted-foreground hover:text-destructive"
                    title="Descartar rascunho e limpar o formulário"
                  >
                    <Trash2 className="h-4 w-4 mr-1" /> Descartar
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {step < 4 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={saveAndClose}
                    disabled={!isFormDirty(form)}
                    title="Salvar como rascunho e fechar"
                  >
                    <Save className="h-4 w-4 mr-1" /> Salvar e fechar
                  </Button>
                )}
                {step < 3 && (
                  <Button
                    size="sm"
                    disabled={step === 1 && !canNextStep1}
                    onClick={() => setStep(step + 1)}
                    className="bg-foreground text-background hover:bg-foreground/90"
                  >
                    Continuar <ArrowRight className="h-4 w-4 ml-1" />
                  </Button>
                )}
                {step === 3 && (
                  <Button
                    size="sm"
                    disabled={!canSubmit}
                    onClick={() => create.mutate()}
                    className="bg-gold text-gold-foreground hover:bg-gold/90 shadow-gold"
                  >
                    {create.isPending ? (
                      "Criando..."
                    ) : (
                      <>
                        Criar lead <Check className="h-4 w-4 ml-1" />
                      </>
                    )}
                  </Button>
                )}
                {step === 4 && (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={uploading}
                      onClick={() => finishAndGo(true)}
                    >
                      Pular e abrir lead
                    </Button>
                    <Button
                      size="sm"
                      disabled={uploading}
                      onClick={() => finishAndGo(false)}
                      className="bg-gold text-gold-foreground hover:bg-gold/90 shadow-gold"
                    >
                      {uploading ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-1 animate-spin" /> Enviando...
                        </>
                      ) : totalPendingFiles > 0 ? (
                        <>
                          Enviar {totalPendingFiles} e concluir <Check className="h-4 w-4 ml-1" />
                        </>
                      ) : (
                        <>
                          Concluir <Check className="h-4 w-4 ml-1" />
                        </>
                      )}
                    </Button>
                  </>
                )}
              </div>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------- subcomponents ----------
function Field({
  label,
  required,
  icon: Icon,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  icon?: any;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          {Icon && <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />}
          {label} {required && <span className="text-destructive">*</span>}
        </Label>
        {hint && <span className="text-[10px] text-muted-foreground">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-4 py-2.5 flex items-center justify-between text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  );
}
