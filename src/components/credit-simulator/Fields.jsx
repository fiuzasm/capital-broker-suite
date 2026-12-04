import { Children, cloneElement, isValidElement, useId } from "react";
import { Calculator } from "lucide-react";
function Section({ icon, title, action, children }) {
  return (
    <div className="bg-card border border-border rounded-xl p-5 shadow-card">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-foreground text-sm font-semibold flex items-center gap-2">
          {icon} {title}
        </h2>
        {action}
      </div>
      {children}
    </div>
  );
}
function Field({ label, icon, children }) {
  const id = useId();
  let controlId;
  const content = Children.map(children, (child) => {
    if (
      controlId ||
      !isValidElement(child) ||
      !["input", "select", "textarea"].includes(child.type)
    )
      return child;
    controlId = child.props.id ?? id;
    return cloneElement(child, { id: controlId });
  });
  return (
    <div>
      <label
        htmlFor={controlId}
        className="text-muted-foreground text-xs uppercase tracking-wider block mb-1.5"
      >
        {icon && <span className="inline mr-1 align-middle">{icon}</span>}
        {label}
      </label>
      {content}
    </div>
  );
}
function CalcButton({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center justify-center gap-2 py-3 rounded-lg border-2 text-sm font-semibold transition-all ${active ? "border-gold bg-gold/10 text-gold-text" : "border-border text-muted-foreground hover:border-gold/40 hover:text-foreground"}`}
    >
      <Calculator size={16} /> {children}
    </button>
  );
}
function Stat({ label, value, accent, green }) {
  return (
    <div>
      <label className="text-muted-foreground text-xs block mb-1">{label}</label>
      <div
        className={`px-3 py-2 rounded-lg bg-background border border-border text-sm font-semibold ${accent ? "text-gold-text" : green ? "text-emerald-600" : "text-foreground"}`}
      >
        {value}
      </div>
    </div>
  );
}
export { Section, Field, Stat, CalcButton };

export const inputCls =
  "w-full px-3 py-2 rounded-lg bg-background border border-border text-foreground text-sm outline-none focus:border-gold/60 transition-all placeholder:text-muted-foreground";
