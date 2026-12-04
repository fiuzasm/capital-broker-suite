import * as React from "react";
import { inputCls, Field, Section, Stat } from "./Fields.jsx";
import { formatBRL, formatInput, parseBRL, formatRateLabelValue } from "./format.js";
import {
  AUTO_EQUITY_PRODUCT_CODE,
  AUTO_EQUITY_MAX_LTV,
  AUTO_EQUITY_MIN_PAID_PERCENT,
  AUTO_EQUITY_CONDITIONS,
  parseVehicleModelYear,
  getAutoEquityMaxVehicleAge,
  isAutoEquityYearEligible,
  calculateAutoEquityPaidPercent,
  calculateAutoEquityPotential,
  calculateAutoEquityScenarios,
} from "@/lib/legacy-credit/auto-equity.js";
import { runProductSimulation as runSimulation } from "@/lib/legacy-credit/amortization";
import { fetchFipe } from "./fipe-client.ts";
import { toast } from "sonner";
import { Car, FileDown, TriangleAlert } from "lucide-react";
import { generateAutoEquitySimulationPdf } from "@/lib/legacy-credit/auto-equity-report.js";
function AutoEquitySimulator() {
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
  const [requestedInput, setRequestedInput] = React.useState("");
  const [autoEquityRateInput, setAutoEquityRateInput] = React.useState("2,0");
  const [autoEquityTermMonths, setAutoEquityTermMonths] = React.useState([24, 36, 48]);
  const [originalFinancedInput, setOriginalFinancedInput] = React.useState("");
  const [outstandingBalanceInput, setOutstandingBalanceInput] = React.useState("");
  const vehicleValue = fipeDetail?.priceValue ?? 0;
  const requestedAmount = React.useMemo(() => parseBRL(requestedInput), [requestedInput]);
  const autoEquityRate = React.useMemo(() => {
    const value = parseFloat(autoEquityRateInput.replace(",", "."));
    return Number.isFinite(value) ? value : 0;
  }, [autoEquityRateInput]);
  const originalFinancedAmount = React.useMemo(
    () => parseBRL(originalFinancedInput),
    [originalFinancedInput],
  );
  const outstandingBalance = React.useMemo(
    () => parseBRL(outstandingBalanceInput),
    [outstandingBalanceInput],
  );
  const paidPercent = React.useMemo(
    () => calculateAutoEquityPaidPercent(originalFinancedAmount, outstandingBalance),
    [originalFinancedAmount, outstandingBalance],
  );
  const vehiclePayload = React.useMemo(
    () => ({
      ...vehicle,
      value: vehicleValue,
      fipeValue: vehicleValue,
      originalFinancedAmount,
      outstandingBalance,
      paidPercent: paidPercent ? paidPercent.toFixed(2) : "",
    }),
    [vehicle, vehicleValue, originalFinancedAmount, outstandingBalance, paidPercent],
  );
  const potentialAmount = React.useMemo(
    () => calculateAutoEquityPotential(vehicleValue),
    [vehicleValue],
  );
  const requestedLtv = React.useMemo(
    () => (vehicleValue > 0 && requestedAmount > 0 ? (requestedAmount / vehicleValue) * 100 : 0),
    [requestedAmount, vehicleValue],
  );
  const exceedsPotential = requestedAmount > 0 && requestedAmount > potentialAmount;
  const selectedModelYear = parseVehicleModelYear(vehicle.modelYear);
  const yearEligible = selectedModelYear
    ? isAutoEquityYearEligible(selectedModelYear, {
        isArmored: vehicle.isArmored === "sim",
        isPcd: vehicle.isPcd === "sim",
      })
    : true;
  const financingFilled =
    vehicle.hasActiveFinancing !== "sim" || (originalFinancedAmount > 0 && outstandingBalance >= 0);
  const financingEligible =
    vehicle.hasActiveFinancing !== "sim" ||
    (financingFilled && paidPercent >= AUTO_EQUITY_MIN_PAID_PERCENT);
  const canProceed =
    Boolean(fipeDetail) &&
    requestedAmount > 0 &&
    !exceedsPotential &&
    yearEligible &&
    financingEligible;
  const scenarios = React.useMemo(
    () =>
      calculateAutoEquityScenarios({
        requestedAmount,
        vehicleValue,
      }),
    [requestedAmount, vehicleValue],
  );
  const quickScenarios = React.useMemo(() => {
    if (!requestedAmount || !vehicleValue || !autoEquityRate) return [];
    return autoEquityTermMonths.map((termMonths) => {
      const result = runSimulation({
        calcType: "price",
        loanValue: requestedAmount,
        emissionCostPct: 0,
        rateMonth: autoEquityRate,
        months: termMonths,
        gracePeriodMonths: 0,
        seguroMipRate: 0,
        seguroDfi: 0,
        taxaAdm: 0,
      });
      return {
        condition: {
          produto: AUTO_EQUITY_PRODUCT_CODE,
          taxa: autoEquityRate,
          indexador: null,
          prazo: termMonths,
          carencia: 0,
          ltv: AUTO_EQUITY_MAX_LTV,
          valorMinimo: 0,
          valorMaximo: potentialAmount,
          tipoAmortizacao: "price",
          dataInicioVigencia: null,
          dataFimVigencia: null,
          instituicaoFinanceira: "Pré-simulação",
          ativo: true,
        },
        result,
        firstInstallment: result.rows[1]?.installment ?? 0,
        lastInstallment: result.rows[result.rows.length - 1]?.installment ?? 0,
        ltv: (requestedAmount / vehicleValue) * 100,
      };
    });
  }, [autoEquityRate, autoEquityTermMonths, potentialAmount, requestedAmount, vehicleValue]);
  const scenariosToShow = scenarios.length > 0 ? scenarios : quickScenarios;
  const canGeneratePdf = canProceed && scenariosToShow.length > 0;
  const vehicleName = [vehicle.brand, vehicle.version || vehicle.model].filter(Boolean).join(" ");
  const updateVehicle = (field, value) =>
    setVehicle((current) => ({
      ...current,
      [field]: value,
    }));
  const clearFipe = () => {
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
      eligibilityNote: "",
    }));
  };
  const fetchBrands = async () => {
    setLoadingBrands(true);
    setFipeError("");
    try {
      const response = await fetchFipe("/api/fipe?action=brands");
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
        `/api/fipe?action=models&brandId=${encodeURIComponent(brandId)}`,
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
        `/api/fipe?action=modelVersions&brandId=${encodeURIComponent(brandId)}&baseModel=${encodeURIComponent(baseModel)}`,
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
        `/api/fipe?action=years&brandId=${encodeURIComponent(brandId)}&modelId=${encodeURIComponent(modelId)}`,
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
        `/api/fipe?action=detail&brandId=${encodeURIComponent(brandId)}&modelId=${encodeURIComponent(modelId)}&yearId=${encodeURIComponent(yearId)}`,
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.userMessage ?? payload.error);
      const detail = payload.detail;
      setFipeDetail(detail);
      setVehicle((current) => ({
        ...current,
        brand: detail.brand,
        model: detail.model,
        version: "",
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
        eligibilityNote: "Modelo sujeito à validação de elegibilidade.",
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
    clearFipe();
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
        version: "",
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
    clearFipe();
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
    clearFipe();
    const selected = versions.find((version) => version.code === modelId);
    setVehicle((current) => ({
      ...current,
      modelId: selected?.code ?? "",
      version: selected?.name ?? "",
    }));
    if (vehicle.brandId && selected?.code) {
      void fetchYears(vehicle.brandId, selected.code);
    }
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
  const retryFipe = () => {
    if (vehicle.brandId && selectedVersionId && selectedYearId) {
      void fetchFipeDetail(vehicle.brandId, selectedVersionId, selectedYearId);
      return;
    }
    if (vehicle.brandId && selectedVersionId) {
      void fetchYears(vehicle.brandId, selectedVersionId);
      return;
    }
    if (vehicle.brandId && modelInput) {
      void fetchModelVersions(vehicle.brandId, modelInput);
      return;
    }
    if (vehicle.brandId) {
      void fetchModels(vehicle.brandId);
      return;
    }
    void fetchBrands();
  };
  const handleGeneratePdf = async () => {
    if (!canProceed) {
      toast.error("Confira a FIPE, valor solicitado e regras de elegibilidade.");
      return;
    }
    if (scenariosToShow.length === 0) {
      toast.error("Informe a taxa estimada para calcular as parcelas.");
      return;
    }
    await generateAutoEquitySimulationPdf({
      customerName: "-",
      requestedAmount,
      potentialAmount,
      vehicle: vehiclePayload,
      scenarios: scenariosToShow,
    });
    toast.success("PDF de Auto Equity gerado com sucesso!");
  };
  const updateAutoEquityTerm = (index, value) => {
    setAutoEquityTermMonths((current) =>
      current.map((term, termIndex) => (termIndex === index ? value : term)),
    );
  };
  return (
    <div className="space-y-5">
      <Section icon={<Car size={16} className="text-gold-text" />} title="Simulação Auto Equity">
        <div className="mb-4 rounded-xl border border-gold/25 bg-gold/5 p-4">
          <p className="text-sm font-semibold text-foreground">Preencha só o essencial.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {
              "Selecione o veículo pela Tabela FIPE. O sistema calcula o limite estimado para análise de até "
            }
            {AUTO_EQUITY_MAX_LTV}% do valor FIPE e valida a elegibilidade do Auto Equity.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-5">
          <Field label="Marca">
            <input
              value={brandInput}
              onChange={(e) => handleBrandInput(e.target.value)}
              className={inputCls}
              placeholder={loadingBrands ? "Carregando marcas..." : "Busque uma marca"}
              list="auto-equity-brand-options"
              disabled={loadingBrands}
            />
            <datalist id="auto-equity-brand-options">
              {brands.map((brand) => (
                <option value={brand.name} key={brand.code} />
              ))}
            </datalist>
            {brandInput && !vehicle.brandId && (
              <p className="mt-1 text-[11px] text-red-500">Marca não permitida para Auto Equity.</p>
            )}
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
              list="auto-equity-model-options"
              disabled={!vehicle.brandId || loadingModels}
            />
            <datalist id="auto-equity-model-options">
              {models.map((model) => (
                <option value={model.name} key={model.code} />
              ))}
            </datalist>
          </Field>
          <Field label="Versão">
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
            {modelInput && !loadingVersions && versions.length === 0 && vehicle.brandId && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                Nenhuma versão foi encontrada para esse modelo.
              </p>
            )}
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
            {selectedVersionId && !loadingYears && years.length === 0 && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                Nenhum ano elegível foi encontrado para esta versão.
              </p>
            )}
          </Field>
          <Field label="Valor FIPE do veículo">
            <div className="rounded-lg border border-border bg-background px-3 py-2 text-sm font-semibold text-foreground">
              {loadingFipe ? "Consultando FIPE..." : vehicleValue ? formatBRL(vehicleValue) : "—"}
            </div>
            {fipeDetail && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                {"Tabela FIPE • Código: "}
                {fipeDetail.codeFipe || "—"}
                {" • Referência:"} {fipeDetail.referenceMonth || "—"}
              </p>
            )}
          </Field>
          <Field label="Valor máximo estimado">
            <div className="rounded-lg border border-gold/35 bg-gold/10 px-3 py-2 text-sm font-semibold text-gold-text">
              {vehicleValue ? `Até ${formatBRL(potentialAmount)}` : "—"}
            </div>
            {vehicleValue > 0 && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                {"Até "}
                {AUTO_EQUITY_MAX_LTV}% da FIPE, sujeito à análise e às regras do produto.
              </p>
            )}
          </Field>
          <Field label="Valor solicitado">
            <input
              value={requestedInput}
              onChange={(e) => setRequestedInput(formatInput(e.target.value))}
              className={inputCls}
              placeholder={potentialAmount ? formatBRL(potentialAmount) : "R$ 70.000"}
              disabled={!vehicleValue}
            />
            {requestedAmount > 0 && (
              <p
                className={`mt-1 text-[11px] ${exceedsPotential ? "text-red-500" : "text-muted-foreground"}`}
              >
                {"LTV solicitado: "}
                {requestedLtv.toFixed(2).replace(".", ",")}%
              </p>
            )}
          </Field>
          <Field label="Taxa estimada (% a.m.)">
            <input
              type="text"
              value={autoEquityRateInput}
              onChange={(e) => setAutoEquityRateInput(e.target.value)}
              className={inputCls}
              placeholder="Ex.: 2,50"
              disabled={!vehicleValue}
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Usada só para estimar parcelas. A taxa final depende da análise.
            </p>
          </Field>
          <Field label="Prazos da simulação">
            <div className="grid grid-cols-3 gap-2">
              {autoEquityTermMonths.map((termMonths, index) => (
                <select
                  value={termMonths}
                  onChange={(e) => updateAutoEquityTerm(index, Number(e.target.value))}
                  className={inputCls}
                  key={index}
                >
                  {[12, 24, 36, 48, 60]
                    .filter(
                      (months) => months === termMonths || !autoEquityTermMonths.includes(months),
                    )
                    .map((months) => (
                      <option value={months} key={months}>
                        {months}m
                      </option>
                    ))}
                </select>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Escolha até três prazos para comparar as parcelas.
            </p>
          </Field>
          <Field label="Veículo blindado?">
            <select
              value={vehicle.isArmored}
              onChange={(e) => updateVehicle("isArmored", e.target.value)}
              className={inputCls}
            >
              <option value="nao">Não</option>
              <option value="sim">Sim</option>
            </select>
          </Field>
          <Field label="Veículo PcD?">
            <select
              value={vehicle.isPcd}
              onChange={(e) => updateVehicle("isPcd", e.target.value)}
              className={inputCls}
            >
              <option value="nao">Não</option>
              <option value="sim">Sim</option>
            </select>
          </Field>
          <Field label="Possui financiamento ativo?">
            <select
              value={vehicle.hasActiveFinancing}
              onChange={(e) => updateVehicle("hasActiveFinancing", e.target.value)}
              className={inputCls}
            >
              <option value="">Selecione</option>
              <option value="sim">Sim</option>
              <option value="nao">Não</option>
            </select>
          </Field>
          {vehicle.hasActiveFinancing === "sim" && (
            <>
              <Field label="Valor originalmente financiado">
                <input
                  value={originalFinancedInput}
                  onChange={(e) => setOriginalFinancedInput(formatInput(e.target.value))}
                  className={inputCls}
                  placeholder="R$ 100.000"
                />
              </Field>
              <Field label="Saldo devedor atual">
                <input
                  value={outstandingBalanceInput}
                  onChange={(e) => setOutstandingBalanceInput(formatInput(e.target.value))}
                  className={inputCls}
                  placeholder="R$ 0,00"
                />
                {originalFinancedAmount > 0 && (
                  <p
                    className={`mt-1 text-[11px] ${financingEligible ? "text-muted-foreground" : "text-red-500"}`}
                  >
                    {"Percentual quitado: "}
                    {paidPercent.toFixed(2).replace(".", ",")}%
                  </p>
                )}
              </Field>
            </>
          )}
        </div>
        {(fipeError || !yearEligible || !financingEligible || vehicle.eligibilityNote) && (
          <div className="mt-4 space-y-2">
            {fipeError && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-500">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span>
                    Não foi possível consultar a Tabela FIPE neste momento. Tente novamente.
                  </span>
                  <button
                    type="button"
                    onClick={retryFipe}
                    className="rounded-lg border border-red-500/40 px-3 py-1 text-xs font-semibold hover:bg-red-500/10"
                  >
                    Tentar novamente
                  </button>
                </div>
              </div>
            )}
            {!yearEligible && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-500">
                Este veículo ultrapassa a idade máxima permitida para esta condição (
                {getAutoEquityMaxVehicleAge({
                  isArmored: vehicle.isArmored === "sim",
                  isPcd: vehicle.isPcd === "sim",
                })}{" "}
                anos).
              </div>
            )}
            {!financingEligible && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-500">
                Veículo ainda não atende ao percentual mínimo quitado exigido para o Auto Equity.
              </div>
            )}
            {vehicle.eligibilityNote && (
              <div className="rounded-xl border border-gold/25 bg-gold/5 p-3 text-sm text-muted-foreground">
                {vehicle.eligibilityNote}
              </div>
            )}
          </div>
        )}
      </Section>
      <div className="rounded-xl border border-border bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-gold-text">
              Auto Equity
            </p>
            <h3 className="mt-1 text-xl font-bold text-foreground">
              {vehicleName || "Veículo em garantia"}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Valor FIPE consultado via backend, com limite estimado para análise.
            </p>
          </div>
          <span className="rounded-full bg-gold/15 px-3 py-1 text-xs font-bold text-gold-text">
            {AUTO_EQUITY_CONDITIONS.length > 0 ? "Condições cadastradas" : "Simulação rápida"}
          </span>
        </div>
        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-5">
          <Stat label="Valor FIPE" value={vehicleValue ? formatBRL(vehicleValue) : "—"} />
          <Stat
            label="Valor máximo estimado"
            value={potentialAmount ? `Até ${formatBRL(potentialAmount)}` : "—"}
            accent
          />
          <Stat
            label="Valor solicitado"
            value={requestedAmount ? formatBRL(requestedAmount) : "—"}
            green={!exceedsPotential}
          />
          <Stat
            label="Prazos"
            value={autoEquityTermMonths.map((term) => `${term}m`).join(" • ")}
            accent
          />
          <Stat
            label="LTV solicitado"
            value={
              requestedAmount && vehicleValue
                ? `${requestedLtv.toFixed(2).replace(".", ",")}%`
                : "—"
            }
          />
        </div>
        {exceedsPotential && (
          <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-500">
            {"O valor solicitado não pode ultrapassar "}
            {AUTO_EQUITY_MAX_LTV}% do valor FIPE do veículo.
          </div>
        )}
        {scenariosToShow.length > 0 ? (
          <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
            {scenariosToShow.map((scenario, index) => (
              <div className="rounded-xl border border-border bg-background/60 p-4" key={index}>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-muted-foreground">
                  {"Cenário "}
                  {String(index + 1).padStart(2, "0")}
                </p>
                <p className="mt-3 text-2xl font-bold text-foreground">
                  {scenario.condition.prazo}
                  {" meses"}
                </p>
                <p className="mt-1 text-sm font-semibold text-gold-text">
                  {"Parcela: "}
                  {formatBRL(scenario.firstInstallment)}
                </p>
                <p className="mt-1 text-xs font-semibold text-muted-foreground">
                  {"Taxa estimada: "}
                  {formatRateLabelValue(scenario.condition.taxa)}% a.m.
                  {scenario.condition.indexador ? ` + ${scenario.condition.indexador}` : ""}
                </p>
                <div className="mt-4 grid gap-2 text-sm">
                  <span className="text-muted-foreground">
                    Valor solicitado:{" "}
                    <strong className="text-foreground">{formatBRL(requestedAmount)}</strong>
                  </span>
                  <span className="text-muted-foreground">
                    Sistema:{" "}
                    <strong className="text-foreground">
                      {scenario.condition.tipoAmortizacao === "price" ? "Price" : "SAC"}
                    </strong>
                  </span>
                  <span className="text-muted-foreground">
                    LTV:{" "}
                    <strong className="text-foreground">
                      {scenario.ltv.toFixed(2).replace(".", ",")}%
                    </strong>
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-5 rounded-2xl border border-gold/25 bg-gold/5 p-5">
            <div className="flex gap-3">
              <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-gold-text" />
              <div>
                <h4 className="font-bold text-foreground">
                  Informe a taxa estimada para calcular as parcelas
                </h4>
                <p className="mt-4 text-sm text-muted-foreground">
                  Escolha três prazos e preencha a taxa mensal estimada. A taxa final será
                  disponibilizada após a análise da instituição financeira. Esta pré-simulação não
                  representa crédito aprovado.
                </p>
              </div>
            </div>
          </div>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={handleGeneratePdf}
            disabled={!canGeneratePdf}
            className="flex items-center gap-2 rounded-lg gradient-primary px-6 py-2.5 text-sm font-semibold text-white shadow-elegant hover:brightness-110 disabled:opacity-50"
          >
            <FileDown size={16} />
            {" Gerar simulação em PDF"}
          </button>
          <button
            type="button"
            onClick={() =>
              canProceed
                ? toast.info(
                    "Fluxo de proposta será conectado após a validação comercial do Auto Equity.",
                  )
                : toast.error("Conclua a consulta FIPE e as validações antes de prosseguir.")
            }
            className="rounded-lg border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground hover:border-gold/50 disabled:opacity-50"
          >
            Iniciar proposta
          </button>
        </div>
      </div>
    </div>
  );
}
export { AutoEquitySimulator };
