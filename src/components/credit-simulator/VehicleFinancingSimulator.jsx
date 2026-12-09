import { parseVehicleModelYear } from "@/lib/legacy-credit/auto-equity.js";
import * as React from "react";
import { inputCls, Field, Section, Stat } from "./Fields.jsx";
import { formatBRL, formatInput, parseBRL, formatRateLabelValue } from "./format.js";
import {
  VEHICLE_FINANCING_DEFAULT_CONFIG,
  annualToMonthlyRate,
  monthlyToAnnualRate,
  calculateVehicleFinancing,
  calculateVehicleFinancingScenarios,
  validateVehicleFinancing,
} from "@/lib/legacy-credit/vehicle-financing.js";
import { useAuth } from "@/hooks/useAuth";
import { fetchFipe } from "./fipe-client.ts";
import { toast } from "sonner";
import { Car, Banknote, FileDown, TriangleAlert } from "lucide-react";
import { generateVehicleFinancingSimulationPdf } from "@/lib/legacy-credit/vehicle-financing-report.js";
function VehicleFinancingSimulator() {
  const { role, user } = useAuth();
  const isAdmin = role === "admin";
  const config = VEHICLE_FINANCING_DEFAULT_CONFIG;
  const [vehicleCondition, setVehicleCondition] = React.useState("seminovo");
  const [vehicle, setVehicle] = React.useState({
    brand: "",
    brandId: "",
    model: "",
    modelId: "",
    version: "",
    manufactureYear: "",
    modelYear: "",
    yearId: "",
    fuel: "",
    value: 0,
    fipeValue: 0,
    fipeCode: "",
    fipeReferenceMonth: "",
    fipeCheckedAt: "",
    fipeProvider: "",
    isPaidOff: "",
    hasActiveFinancing: "",
    originalFinancedAmount: 0,
    outstandingBalance: 0,
    paidPercent: "",
    isArmored: "nao",
    isPcd: "nao",
    owner: "",
    relationship: "",
    eligibilityNote: "",
  });
  const [brands, setBrands] = React.useState([]);
  const [models, setModels] = React.useState([]);
  const [versions, setVersions] = React.useState([]);
  const [years, setYears] = React.useState([]);
  const [brandInput, setBrandInput] = React.useState("");
  const [modelInput, setModelInput] = React.useState("");
  const [selectedVersionId, setSelectedVersionId] = React.useState("");
  const [selectedYearId, setSelectedYearId] = React.useState("");
  const [fipeDetail, setFipeDetail] = React.useState(null);
  const [loadingBrands, setLoadingBrands] = React.useState(false);
  const [loadingModels, setLoadingModels] = React.useState(false);
  const [loadingVersions, setLoadingVersions] = React.useState(false);
  const [loadingYears, setLoadingYears] = React.useState(false);
  const [loadingFipe, setLoadingFipe] = React.useState(false);
  const [fipeError, setFipeError] = React.useState("");
  const [purchaseInput, setPurchaseInput] = React.useState("");
  const [downPaymentInput, setDownPaymentInput] = React.useState("");
  const [termMonths, setTermMonths] = React.useState(48);
  const [useCustomRate, setUseCustomRate] = React.useState(false);
  const [manualRateMode, setManualRateMode] = React.useState(false);
  const [customRateInput, setCustomRateInput] = React.useState("11,90");
  const [customRateType, setCustomRateType] = React.useState("annual");
  const [savedSimulations, setSavedSimulations] = React.useState([]);
  React.useEffect(() => {
    setSavedSimulations(readVehicleHistory(user?.id));
  }, [user?.id]);
  const purchasePrice = React.useMemo(() => parseBRL(purchaseInput), [purchaseInput]);
  const downPayment = React.useMemo(() => parseBRL(downPaymentInput), [downPaymentInput]);
  const customRate = React.useMemo(() => {
    const parsed = parseFloat(customRateInput.replace(",", "."));
    return Number.isFinite(parsed) ? parsed : 0;
  }, [customRateInput]);
  const annualInterestRate = React.useMemo(() => {
    if (!useCustomRate) return config.annualInterestRate;
    return customRateType === "annual" ? customRate : monthlyToAnnualRate(customRate);
  }, [config.annualInterestRate, customRate, customRateType, useCustomRate]);
  const monthlyInterestRate = React.useMemo(() => {
    if (!useCustomRate) return config.monthlyInterestRate;
    return customRateType === "monthly" ? customRate : annualToMonthlyRate(customRate);
  }, [config.monthlyInterestRate, customRate, customRateType, useCustomRate]);
  const simulationInput = React.useMemo(
    () => ({
      vehicleCondition,
      vehicleBrand: vehicle.brand,
      vehicleBrandId: vehicle.brandId ?? "",
      vehicleModel: vehicle.model,
      vehicleModelId: vehicle.modelId ?? "",
      vehicleVersion: vehicle.version,
      vehicleYear: vehicle.modelYear,
      vehicleYearId: vehicle.yearId ?? "",
      fipeDetail,
      purchasePrice,
      downPayment,
      termMonths,
      annualInterestRate,
      monthlyInterestRate,
      bankReference: config.bankReference,
      usedCustomRate: useCustomRate,
      customRateType: useCustomRate ? customRateType : void 0,
    }),
    [
      annualInterestRate,
      config.bankReference,
      customRateType,
      downPayment,
      fipeDetail,
      isAdmin,
      monthlyInterestRate,
      purchasePrice,
      termMonths,
      useCustomRate,
      vehicle,
      vehicleCondition,
    ],
  );
  const validationErrors = React.useMemo(
    () => validateVehicleFinancing(simulationInput),
    [simulationInput],
  );
  const result = React.useMemo(() => calculateVehicleFinancing(simulationInput), [simulationInput]);
  const comparisonTerms = React.useMemo(
    () => config.availableTerms.filter((term) => term <= config.maxTermMonths),
    [config.availableTerms, config.maxTermMonths],
  );
  const scenarios = React.useMemo(
    () => calculateVehicleFinancingScenarios(simulationInput, comparisonTerms),
    [comparisonTerms, simulationInput],
  );
  const canSimulate = validationErrors.length === 0;
  const vehicleName = [vehicle.brand, vehicle.version || vehicle.model].filter(Boolean).join(" ");
  const handleRateOptionChange = (value) => {
    if (value === "manual") {
      setManualRateMode(true);
      setUseCustomRate(true);
      setCustomRateType("annual");
      return;
    }
    setManualRateMode(false);
    setCustomRateType("annual");
    setCustomRateInput(value.replace(".", ","));
    setUseCustomRate(Number(value) !== config.annualInterestRate);
  };
  const clearVehicleFipe = () => {
    setSelectedYearId("");
    setFipeDetail(null);
    setFipeError("");
    setVehicle((current) => ({
      ...current,
      manufactureYear: "",
      modelYear: "",
      yearId: "",
      fuel: "",
      value: 0,
      fipeValue: 0,
      fipeCode: "",
      fipeReferenceMonth: "",
      fipeCheckedAt: "",
      fipeProvider: "",
    }));
  };
  const fetchBrands = async () => {
    setLoadingBrands(true);
    setFipeError("");
    try {
      const response = await fetchFipe("/api/fipe?action=brands&product=vehicle_financing");
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.userMessage ?? payload.error);
      setBrands(payload.brands ?? []);
    } catch {
      setFipeError("Não foi possível consultar a Tabela FIPE neste momento. Tente novamente.");
    } finally {
      setLoadingBrands(false);
    }
  };
  const fetchModels = async (brandId) => {
    setLoadingModels(true);
    setFipeError("");
    try {
      const response = await fetchFipe(
        `/api/fipe?action=models&product=vehicle_financing&brandId=${encodeURIComponent(brandId)}`,
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.userMessage ?? payload.error);
      setModels(payload.models ?? []);
    } catch {
      setFipeError("Não foi possível consultar a Tabela FIPE neste momento. Tente novamente.");
    } finally {
      setLoadingModels(false);
    }
  };
  const fetchModelVersions = async (brandId, baseModel) => {
    setLoadingVersions(true);
    setFipeError("");
    try {
      const response = await fetchFipe(
        `/api/fipe?action=modelVersions&product=vehicle_financing&brandId=${encodeURIComponent(brandId)}&baseModel=${encodeURIComponent(baseModel)}`,
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.userMessage ?? payload.error);
      setVersions(payload.versions ?? []);
    } catch {
      setFipeError("Não foi possível consultar a Tabela FIPE neste momento. Tente novamente.");
    } finally {
      setLoadingVersions(false);
    }
  };
  const fetchYears = async (brandId, modelId) => {
    setLoadingYears(true);
    setFipeError("");
    try {
      const response = await fetchFipe(
        `/api/fipe?action=years&product=vehicle_financing&brandId=${encodeURIComponent(brandId)}&modelId=${encodeURIComponent(modelId)}`,
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.userMessage ?? payload.error);
      setYears(payload.years ?? []);
    } catch {
      setFipeError("Não foi possível consultar a Tabela FIPE neste momento. Tente novamente.");
    } finally {
      setLoadingYears(false);
    }
  };
  const fetchFipeDetail = async (brandId, modelId, yearId) => {
    setLoadingFipe(true);
    setFipeError("");
    setFipeDetail(null);
    try {
      const response = await fetchFipe(
        `/api/fipe?action=detail&product=vehicle_financing&brandId=${encodeURIComponent(brandId)}&modelId=${encodeURIComponent(modelId)}&yearId=${encodeURIComponent(yearId)}`,
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.userMessage ?? payload.error);
      const detail = payload.detail;
      setFipeDetail(detail);
      setPurchaseInput((current) => current || formatInput(String(Math.round(detail.priceValue))));
      setVehicle((current) => ({
        ...current,
        brand: detail.brand,
        model: detail.model,
        manufactureYear: String(detail.modelYear || ""),
        modelYear: String(detail.modelYear || ""),
        yearId,
        fuel: detail.fuel,
        value: detail.priceValue,
        fipeValue: detail.priceValue,
        fipeCode: detail.codeFipe,
        fipeReferenceMonth: detail.referenceMonth,
        fipeCheckedAt: detail.checkedAt,
        fipeProvider: detail.provider,
      }));
    } catch {
      setFipeError("Não foi possível consultar a Tabela FIPE neste momento. Tente novamente.");
    } finally {
      setLoadingFipe(false);
    }
  };
  React.useEffect(() => {
    void fetchBrands();
  }, []);
  const handleBrandInput = (value) => {
    setBrandInput(value);
    setModelInput("");
    setModels([]);
    setVersions([]);
    setYears([]);
    setSelectedVersionId("");
    clearVehicleFipe();
    const selected = brands.find(
      (brand) =>
        brand.name.toLowerCase() === value.trim().toLowerCase() ||
        brand.fipeName?.toLowerCase() === value.trim().toLowerCase(),
    );
    if (!selected) {
      setVehicle((current) => ({
        ...current,
        brand: "",
        brandId: "",
        model: "",
        modelId: "",
      }));
      return;
    }
    setVehicle((current) => ({
      ...current,
      brand: selected.name,
      brandId: selected.code,
      model: "",
      modelId: "",
      version: "",
    }));
    void fetchModels(selected.code);
  };
  const handleModelInput = (value) => {
    setModelInput(value);
    setVersions([]);
    setYears([]);
    setSelectedVersionId("");
    clearVehicleFipe();
    const selected = models.find(
      (model) => model.name.toLowerCase() === value.trim().toLowerCase(),
    );
    if (!selected || !vehicle.brandId) {
      setVehicle((current) => ({
        ...current,
        model: "",
        modelId: "",
        version: "",
      }));
      return;
    }
    setVehicle((current) => ({
      ...current,
      model: selected.name,
      modelId: "",
      version: "",
    }));
    void fetchModelVersions(vehicle.brandId, selected.name);
  };
  const handleVersionChange = (modelId) => {
    setSelectedVersionId(modelId);
    setYears([]);
    clearVehicleFipe();
    const selected = versions.find((version) => version.code === modelId);
    setVehicle((current) => ({
      ...current,
      modelId: selected?.code ?? "",
      version: selected?.name ?? "",
    }));
    if (vehicle.brandId && selected?.code) void fetchYears(vehicle.brandId, selected.code);
  };
  const handleYearChange = (yearId) => {
    setSelectedYearId(yearId);
    setFipeDetail(null);
    setFipeError("");
    const selected = years.find((year) => year.code === yearId);
    const modelYear = selected ? parseVehicleModelYear(selected.name) : 0;
    setVehicle((current) => ({
      ...current,
      manufactureYear: modelYear ? String(modelYear) : "",
      modelYear: modelYear ? String(modelYear) : "",
      yearId,
      fuel: "",
      value: 0,
      fipeValue: 0,
      fipeCode: "",
      fipeReferenceMonth: "",
      fipeCheckedAt: "",
      fipeProvider: "",
    }));
    if (vehicle.brandId && selectedVersionId && yearId) {
      void fetchFipeDetail(vehicle.brandId, selectedVersionId, yearId);
    }
  };
  const handleGeneratePdf = async () => {
    if (!canSimulate) {
      toast.error(validationErrors[0] ?? "Confira os dados da simulação.");
      return;
    }
    await generateVehicleFinancingSimulationPdf({
      simulation: simulationInput,
      result,
      scenarios,
    });
    toast.success("PDF de financiamento de automóvel gerado com sucesso!");
  };
  const handleSaveSimulation = () => {
    if (!user || !canSimulate) {
      toast.error(validationErrors[0] ?? "Confira os dados antes de salvar.");
      return;
    }
    const createdAt = new Date().toISOString();
    const entry = {
      simulationId: crypto.randomUUID(),
      productType: "vehicle_financing",
      ...simulationInput,
      result,
      scenarios,
      createdBy: user.id,
      createdAt,
      updatedAt: createdAt,
      ...(isAdmin &&
        useCustomRate && {
          rateEdit: {
            previousRate: config.annualInterestRate,
            newRate: customRate,
            rateType: customRateType,
          },
        }),
    };
    try {
      const history = [entry, ...readVehicleHistory(user.id)];
      localStorage.setItem(`vehicle-financing-simulations:${user.id}`, JSON.stringify(history));
      setSavedSimulations(history);
      toast.success("Simulação salva no histórico local.");
    } catch {
      toast.error("Não foi possível salvar a simulação neste navegador.");
    }
  };
  const handleDuplicateSimulation = () => {
    setDownPaymentInput(downPaymentInput);
    setPurchaseInput(purchaseInput);
    toast.info("Simulação duplicada na tela para ajuste.");
  };
  const handleClearSimulation = () => {
    setDownPaymentInput("");
    setPurchaseInput(
      fipeDetail?.priceValue ? formatInput(String(Math.round(fipeDetail.priceValue))) : "",
    );
    toast.success("Valores da simulação limpos.");
  };
  return (
    <div className="space-y-5">
      <Section icon={<Car size={16} className="text-gold-text" />} title="Dados do veículo">
        <div className="mb-4 rounded-xl border border-gold/25 bg-gold/5 p-4">
          <p className="text-sm font-semibold text-foreground">
            {"Financiamento de automóvel com referência "}
            {config.bankReference}.
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {"Taxa de referência: "}
            {formatRateLabelValue(config.annualInterestRate)}% a.a. • {config.observations}
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
          <Field label="Condição do veículo">
            <select
              value={vehicleCondition}
              onChange={(e) => setVehicleCondition(e.target.value)}
              className={inputCls}
            >
              <option value="novo">Novo / 0 km</option>
              <option value="seminovo">Seminovo / Usado</option>
            </select>
          </Field>
          <Field label="Marca">
            <input
              value={brandInput}
              onChange={(e) => handleBrandInput(e.target.value)}
              className={inputCls}
              placeholder={loadingBrands ? "Carregando marcas..." : "Busque uma marca"}
              list="vehicle-financing-brand-options"
              disabled={loadingBrands}
            />
            <datalist id="vehicle-financing-brand-options">
              {brands.map((brand) => (
                <option value={brand.name} key={brand.code} />
              ))}
            </datalist>
          </Field>
          <Field label="Modelo">
            <input
              value={modelInput}
              onChange={(e) => handleModelInput(e.target.value)}
              className={inputCls}
              placeholder={
                loadingModels
                  ? "Carregando modelos..."
                  : vehicle.brandId
                    ? "Busque o modelo"
                    : "Selecione a marca primeiro"
              }
              list="vehicle-financing-model-options"
              disabled={!vehicle.brandId || loadingModels}
            />
            <datalist id="vehicle-financing-model-options">
              {models.map((model) => (
                <option value={model.name} key={model.code} />
              ))}
            </datalist>
          </Field>
          <Field label="Modelo / versão">
            <select
              value={selectedVersionId}
              onChange={(e) => handleVersionChange(e.target.value)}
              className={inputCls}
              disabled={!modelInput || loadingVersions}
            >
              <option value="">
                {loadingVersions
                  ? "Carregando versões..."
                  : modelInput
                    ? "Selecione a versão"
                    : "Selecione o modelo primeiro"}
              </option>
              {versions.map((version) => (
                <option value={version.code} key={version.code}>
                  {version.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Ano">
            <select
              value={selectedYearId}
              onChange={(e) => handleYearChange(e.target.value)}
              className={inputCls}
              disabled={!selectedVersionId || loadingYears}
            >
              <option value="">
                {loadingYears
                  ? "Carregando anos..."
                  : selectedVersionId
                    ? "Selecione o ano"
                    : "Selecione a versão primeiro"}
              </option>
              {years.map((year) => (
                <option value={year.code} key={year.code}>
                  {year.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Valor FIPE">
            <div className="rounded-lg border border-border bg-background px-3 py-2 text-sm font-semibold text-foreground">
              {loadingFipe
                ? "Consultando FIPE..."
                : fipeDetail
                  ? formatBRL(fipeDetail.priceValue)
                  : "—"}
            </div>
            {fipeDetail && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                {"Código: "}
                {fipeDetail.codeFipe || "—"}
                {" • Referência:"} {fipeDetail.referenceMonth || "—"}
              </p>
            )}
          </Field>
          <Field label="Valor de compra do veículo">
            <input
              value={purchaseInput}
              onChange={(e) => setPurchaseInput(formatInput(e.target.value))}
              className={inputCls}
              placeholder="R$ 115.000"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Usado para calcular entrada, valor financiado e parcela.
            </p>
          </Field>
          <Field label="Valor da entrada">
            <input
              value={downPaymentInput}
              onChange={(e) => setDownPaymentInput(formatInput(e.target.value))}
              className={inputCls}
              placeholder="R$ 20.000"
            />
            <p
              className={`mt-1 text-[11px] ${downPayment > result.vehicleValue ? "text-red-500" : "text-muted-foreground"}`}
            >
              {"Entrada: "}
              {result.downPaymentPercentage.toFixed(2).replace(".", ",")}%
            </p>
          </Field>
        </div>
        {fipeError && (
          <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-500">
            {fipeError}
          </div>
        )}
      </Section>
      <Section
        icon={<Banknote size={16} className="text-gold-text" />}
        title="Condições do financiamento"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <Field label="Valor do veículo">
            <div className="rounded-lg border border-border bg-background px-3 py-2 text-sm font-semibold text-foreground">
              {result.vehicleValue ? formatBRL(result.vehicleValue) : "—"}
            </div>
          </Field>
          <Field label="Valor a financiar">
            <div className="rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-sm font-bold text-gold-text">
              {result.financedAmount ? formatBRL(result.financedAmount) : "—"}
            </div>
            {result.financedPercentage > 0 && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                {"Percentual financiado: "}
                {result.financedPercentage.toFixed(2).replace(".", ",")}%
              </p>
            )}
          </Field>
          <Field label="Prazo">
            <select
              value={termMonths}
              onChange={(e) => setTermMonths(Number(e.target.value))}
              className={inputCls}
            >
              {config.availableTerms.map((term) => (
                <option value={term} key={term}>
                  {term}
                  {" meses"}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Taxa utilizada">
            <select
              value={manualRateMode ? "manual" : String(annualInterestRate)}
              onChange={(e) => handleRateOptionChange(e.target.value)}
              className={inputCls}
            >
              {config.annualInterestRateOptions.map((rate) => (
                <option value={rate} key={rate}>
                  {formatRateLabelValue(rate)}% a.a.
                </option>
              ))}
              {isAdmin && <option value="manual">Taxa manual</option>}
            </select>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {"Equivalente: "}
              {formatRateLabelValue(monthlyInterestRate)}% a.m.
            </p>
          </Field>
        </div>
        {isAdmin && manualRateMode && (
          <div className="mt-4 rounded-xl border border-border bg-background/50 p-4">
            <p className="mb-3 text-sm font-semibold text-foreground">Taxa personalizada</p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <Field label="Taxa">
                <input
                  value={customRateInput}
                  onChange={(e) => {
                    setCustomRateInput(e.target.value);
                    setUseCustomRate(true);
                  }}
                  className={inputCls}
                  placeholder="11,90"
                />
              </Field>
              <Field label="Tipo da taxa">
                <select
                  value={customRateType}
                  onChange={(e) => setCustomRateType(e.target.value)}
                  className={inputCls}
                >
                  <option value="annual">% ao ano</option>
                  <option value="monthly">% ao mês</option>
                </select>
              </Field>
            </div>
          </div>
        )}
      </Section>
      <div className="rounded-xl border border-border bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-gold-text">
              Financiamento de automóvel
            </p>
            <h3 className="mt-1 text-xl font-bold text-foreground">
              {vehicleName || "Escolha um veículo"}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {"CET: "}
              {result.cetLabel}. Percentual financiado sujeito à política de crédito da instituição.
            </p>
          </div>
          <span className="rounded-full bg-gold/15 px-3 py-1 text-xs font-bold text-gold-text">
            {"Referência "}
            {config.bankReference}
          </span>
        </div>
        {canSimulate ? (
          <>
            <div className="mt-5 rounded-2xl border border-gold/35 bg-gold/10 p-5">
              <p className="text-sm font-semibold text-muted-foreground">Parcela estimada</p>
              <p className="mt-2 text-3xl font-bold text-foreground">
                {termMonths}
                {"x de "}
                {formatBRL(result.installmentAmount)}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                {"Total das parcelas: "}
                {formatBRL(result.totalInstallments)}
                {" • Juros estimados:"} {formatBRL(result.totalInterest)}
              </p>
            </div>
            <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-4">
              <Stat label="Valor do veículo" value={formatBRL(result.vehicleValue)} />
              <Stat label="Entrada" value={formatBRL(downPayment)} accent />
              <Stat label="Valor financiado" value={formatBRL(result.financedAmount)} green />
              <Stat label="Total estimado pago" value={formatBRL(result.totalCost)} />
            </div>
            <div className="mt-5">
              <h4 className="mb-3 text-sm font-bold text-foreground">Compare os prazos</h4>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                {scenarios.map((scenario) => (
                  <div
                    className={`rounded-xl border p-4 ${scenario.termMonths === termMonths ? "border-gold bg-gold/10" : "border-border bg-background/60"}`}
                    key={scenario.termMonths}
                  >
                    <p className="text-xs font-bold uppercase tracking-[0.18em] text-muted-foreground">
                      {scenario.termMonths}x
                    </p>
                    <p className="mt-2 text-lg font-bold text-foreground">
                      {formatBRL(scenario.installmentAmount)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="mt-5 rounded-2xl border border-gold/25 bg-gold/5 p-5">
            <div className="flex gap-3">
              <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-gold-text" />
              <div>
                <h4 className="font-bold text-foreground">Complete os dados para simular</h4>
                <p className="mt-2 text-sm text-muted-foreground">
                  {validationErrors[0] ?? "Escolha o veículo, informe valor de compra e entrada."}
                </p>
              </div>
            </div>
          </div>
        )}
        <div className="mt-5 rounded-xl border border-border bg-background/60 p-4 text-sm text-muted-foreground">
          {config.disclaimer}
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={handleSaveSimulation}
            className="rounded-lg border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground hover:border-gold/50"
          >
            Salvar simulação
          </button>
          <button
            type="button"
            onClick={handleDuplicateSimulation}
            className="rounded-lg border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground hover:border-gold/50"
          >
            Duplicar
          </button>
          <button
            type="button"
            onClick={handleClearSimulation}
            className="rounded-lg border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground hover:border-red-500/50 hover:text-red-500"
          >
            Limpar
          </button>
          <button
            type="button"
            onClick={handleGeneratePdf}
            disabled={!canSimulate}
            className="flex items-center gap-2 rounded-lg gradient-primary px-6 py-2.5 text-sm font-semibold text-white shadow-elegant hover:brightness-110 disabled:opacity-50"
          >
            <FileDown size={16} />
            {" Gerar simulação em PDF"}
          </button>
        </div>
      </div>
      {savedSimulations.length > 0 && (
        <Section title="Histórico neste navegador">
          <ul className="space-y-2">
            {savedSimulations.map((entry) => (
              <li
                key={entry.simulationId}
                className="flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm"
              >
                <span>
                  {entry.vehicleBrand} {entry.vehicleModel}
                  {" · "}
                  {new Date(entry.createdAt).toLocaleDateString("pt-BR")}
                  {" · "}
                  {formatBRL(entry.result.financedAmount)}
                </span>
                <button
                  type="button"
                  className="rounded-lg border px-3 py-2"
                  onClick={() =>
                    generateVehicleFinancingSimulationPdf({
                      simulation: entry,
                      result: entry.result,
                      scenarios: entry.scenarios,
                    }).catch(() => toast.error("Não foi possível gerar o PDF salvo."))
                  }
                >
                  Baixar PDF salvo
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

function readVehicleHistory(userId) {
  if (!userId) return [];
  const read = (key) => {
    try {
      const data = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (!Array.isArray(data)) return [];
      return data.filter(
        (entry) =>
          entry?.createdBy === userId &&
          typeof entry.simulationId === "string" &&
          Number.isFinite(entry.result?.financedAmount) &&
          Array.isArray(entry.scenarios),
      );
    } catch {
      return [];
    }
  };
  const current = read(`vehicle-financing-simulations:${userId}`);
  const ids = new Set(current.map((entry) => entry.simulationId));
  return [
    ...current,
    ...read("vehicle-financing-simulations").filter((entry) => !ids.has(entry.simulationId)),
  ];
}

export { VehicleFinancingSimulator };
