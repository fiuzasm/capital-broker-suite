import { CREDIT_PRODUCTS, getProduct } from "./products.js";
import { AUTO_EQUITY_MAX_LTV } from "@/lib/legacy-credit/auto-equity.js";
import { Banknote, Calculator, Car, House } from "lucide-react";
function ProductGate({ value, onContinue, onIntent, roleGraceMax }) {
  const product = getProduct(value);
  return (
    <div className="mx-auto max-w-[1180px] overflow-hidden rounded-3xl border border-gold/25 bg-card shadow-card">
      <div className="border-b border-border bg-gradient-to-r from-gold/10 via-transparent to-transparent px-3 py-4 sm:px-8 sm:py-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-gold/50 bg-gold/15 text-gold-text">
              <Calculator size={24} />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-foreground">Nova simulação</h2>
              <p className="text-sm text-muted-foreground">
                Selecione o produto para consultar as condições da simulação.
              </p>
            </div>
          </div>
          <div className="rounded-2xl border border-border bg-background/80 px-4 py-3 text-right">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
              Produto inicial
            </p>
            <p className="mt-1 text-sm font-semibold text-foreground">{product.name}</p>
          </div>
        </div>
      </div>
      <div className="px-3 py-5 sm:px-8 sm:py-8">
        <div className="mb-7 text-center">
          <h3 className="text-2xl font-bold text-foreground">Qual produto deseja simular?</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Selecione uma modalidade para montar a simulação com as regras corretas.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {CREDIT_PRODUCTS.map((item) => {
            const active = item.key === value;
            const graceText =
              item.maxGrace > 0 ? `${Math.min(item.maxGrace, roleGraceMax)} meses` : "Sem carência";
            const isAutoEquity = item.key === "auto_equity";
            const isVehicleProduct = item.key === "auto_equity" || item.key === "vehicle_financing";
            const isRealEstateProduct =
              item.key === "home_equity" || item.key === "real_estate_financing";
            const rateText = isAutoEquity
              ? `Até ${AUTO_EQUITY_MAX_LTV}% da FIPE`
              : item.rateLabel === "Condições após análise"
                ? item.rateLabel
                : `A partir de ${item.rateLabel}`;
            const termText = isAutoEquity
              ? "Sob análise"
              : item.maxMonths > 0
                ? `Até ${item.maxMonths} meses`
                : "Sob análise";
            const statusLabel = "Disponível";
            return (
              <button
                type="button"
                onPointerEnter={() => onIntent(item.key)}
                onFocus={() => onIntent(item.key)}
                onClick={() => onContinue(item.key)}
                className={`group relative flex min-h-[300px] flex-col overflow-hidden rounded-2xl border p-5 text-left transition-all ${active ? "border-gold bg-gradient-to-br from-gold/20 via-gold/10 to-background text-foreground shadow-elegant" : "border-border bg-background/50 text-muted-foreground motion-safe:hover:-translate-y-0.5 hover:border-gold/50 hover:bg-card hover:text-foreground hover:shadow-card"}`}
                key={item.key}
              >
                <span
                  className={`pointer-events-none absolute inset-x-0 top-0 h-1 ${active ? "bg-gold" : "bg-transparent group-hover:bg-gold/60"}`}
                />
                <span
                  className={`absolute right-4 top-4 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${active ? "bg-gold text-gold-foreground" : "bg-muted text-muted-foreground"}`}
                >
                  {statusLabel}
                </span>
                <div className="mb-5 flex items-center gap-3 pr-20">
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${active ? "border-gold/60 bg-gold/20 text-gold-text" : "border-border bg-muted/40 text-muted-foreground group-hover:text-gold-text"}`}
                  >
                    {isVehicleProduct ? (
                      <Car size={22} />
                    ) : isRealEstateProduct ? (
                      <House size={22} />
                    ) : (
                      <Banknote size={22} />
                    )}
                  </div>
                </div>
                <h4 className="min-h-[58px] text-[1.35rem] font-bold leading-tight text-foreground">
                  {item.name}
                </h4>
                <div className="mt-5 grid gap-2.5">
                  <div className="rounded-2xl border border-border/80 bg-background/70 p-3.5">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                      {isAutoEquity ? "Valor potencial" : "Taxa"}
                    </p>
                    <p className="mt-1 text-base font-bold leading-snug text-gold-text">
                      {rateText}
                    </p>
                    {isAutoEquity ? (
                      <p className="mt-1 text-[11px] font-medium text-muted-foreground">
                        Taxa e parcela após análise.
                      </p>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-2xl border border-border/80 bg-background/70 p-3.5">
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                        Prazo
                      </p>
                      <p className="mt-1 text-sm font-bold leading-snug text-foreground">
                        {termText}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-border/80 bg-background/70 p-3.5">
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                        Carência
                      </p>
                      <p className="mt-1 text-sm font-bold leading-snug text-foreground">
                        {graceText}
                      </p>
                    </div>
                  </div>
                </div>
                <p className="mt-auto pt-5 text-sm font-bold text-gold-text">
                  {active ? "Abrir simulação" : "Selecionar"}
                  {" →"}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
function SelectedProductBanner({ product, roleGraceMax, onChangeProduct }) {
  return (
    <div className="rounded-2xl border border-gold/25 bg-gold/5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-gold-text">
            Produto selecionado
          </p>
          <h2 className="mt-1 text-lg font-bold text-foreground">{product.name}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {product.rateLabel === "Condições após análise"
              ? product.rateLabel
              : `A partir de ${product.rateLabel}`}{" "}
            {"• "}
            {product.correctionLabel}
            {product.maxMonths > 0 ? ` • até ${product.maxMonths} meses` : ""}
            {product.maxGrace > 0
              ? ` • carência até ${Math.min(product.maxGrace, roleGraceMax)} meses`
              : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={onChangeProduct}
          className="rounded-lg border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground hover:border-gold/50"
        >
          Trocar produto
        </button>
      </div>
    </div>
  );
}
export { ProductGate, SelectedProductBanner };
