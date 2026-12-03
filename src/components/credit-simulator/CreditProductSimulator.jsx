import * as React from "react";
import { getProduct } from "./products.js";
import { useAuth } from "@/hooks/useAuth";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Calculator, ReceiptText } from "lucide-react";
import { ProductGate, SelectedProductBanner } from "./ProductPicker.jsx";
import { SimpleSimulator, FullSimulator } from "./PropertySimulation.jsx";
import { AutoEquitySimulator } from "./AutoEquitySimulator.jsx";
import { VehicleFinancingSimulator } from "./VehicleFinancingSimulator.jsx";
function SimulatorForm({ defaults, initialProduct }) {
  const { role } = useAuth();
  const isAdmin = role === "admin";
  const simpleGraceMax = isAdmin ? 12 : 6;
  const fullGraceMax = isAdmin ? 12 : 3;
  const [selectedProductKey, setSelectedProductKey] = React.useState(
    () => getProduct(initialProduct).key,
  );
  const [hasChosenProduct, setHasChosenProduct] = React.useState(Boolean(initialProduct));
  const selectedProduct = getProduct(selectedProductKey);
  if (!hasChosenProduct) {
    return (
      <ProductGate
        value={selectedProductKey}
        roleGraceMax={isAdmin ? 12 : 6}
        onContinue={(nextKey) => {
          setSelectedProductKey(nextKey);
          setHasChosenProduct(true);
        }}
      />
    );
  }
  return (
    <div className="space-y-5">
      <SelectedProductBanner
        product={selectedProduct}
        roleGraceMax={isAdmin ? 12 : 6}
        onChangeProduct={() => setHasChosenProduct(false)}
      />
      {selectedProductKey === "auto_equity" ? (
        <AutoEquitySimulator />
      ) : selectedProductKey === "vehicle_financing" ? (
        <VehicleFinancingSimulator />
      ) : (
        <Tabs defaultValue="simple" className="w-full">
          <TabsList className="mb-4">
            <TabsTrigger value="simple">
              <Calculator className="h-4 w-4 mr-2" />
              Simulação Simples
            </TabsTrigger>
            <TabsTrigger value="full">
              <ReceiptText className="h-4 w-4 mr-2" />
              Simulação Completa
            </TabsTrigger>
          </TabsList>
          <TabsContent value="simple">
            <SimpleSimulator
              defaults={defaults}
              graceMax={simpleGraceMax}
              productKey={selectedProductKey}
              key={`simple-${selectedProductKey}`}
            />
          </TabsContent>
          <TabsContent value="full">
            <FullSimulator
              defaults={defaults}
              graceMax={fullGraceMax}
              productKey={selectedProductKey}
              key={`full-${selectedProductKey}`}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
export { SimulatorForm };
