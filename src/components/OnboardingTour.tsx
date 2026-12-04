import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CircleHelp, Sparkles, Users, Calculator, FileText, Bell, Search } from "lucide-react";

const STORAGE_PREFIX = "fc.onboarding.done.";

const STEPS = [
  {
    icon: Sparkles,
    title: "Bem-vindo ao CRM Ferreira Costa Capital",
    body: "Aqui você gerencia leads de crédito com garantia de imóvel do primeiro contato até a comissão paga.",
  },
  {
    icon: Users,
    title: "Cadastre e acompanhe seus leads",
    body: "Em 'Leads' você cria novos clientes, anexa documentos, gera defesa comercial com IA e acompanha o status no funil.",
  },
  {
    icon: Calculator,
    title: "Simule operações em segundos",
    body: "Use a 'Simulação' para gerar PDFs profissionais com Price ou SAC para enviar ao cliente.",
  },
  {
    icon: FileText,
    title: "Documentos versionados",
    body: "Toda nova versão de um documento fica salva no histórico — você não perde nenhum envio anterior.",
  },
  {
    icon: Bell,
    title: "Receba alertas em tempo real",
    body: "O sino no topo avisa sobre mudanças de etapa, documentos aprovados/reprovados e novas tarefas.",
  },
  {
    icon: Search,
    title: "Busca rápida com Cmd+K",
    body: "Pressione Cmd+K (ou Ctrl+K) para encontrar qualquer lead, corretor ou página em segundos.",
  },
];

export function OnboardingTour() {
  const { user, role } = useAuth();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  const finish = () => {
    if (user && typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_PREFIX + user.id, "1");
    }
    setOpen(false);
    setStep(0);
  };

  if (role !== "corretor") return null;
  const Step = STEPS[step];
  const Icon = Step.icon;
  const isLast = step === STEPS.length - 1;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          className="size-11 text-muted-foreground lg:size-9"
          aria-label="Guia do CRM"
        >
          <CircleHelp className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mx-auto mb-3 h-14 w-14 rounded-2xl gradient-gold flex items-center justify-center shadow-gold">
            <Icon className="h-7 w-7 text-gold-foreground" strokeWidth={1.75} />
          </div>
          <DialogTitle className="text-center text-xl">{Step.title}</DialogTitle>
          <DialogDescription className="text-center text-[14px] leading-relaxed">
            {Step.body}
          </DialogDescription>
        </DialogHeader>

        <div className="flex justify-center gap-1.5 my-2">
          {STEPS.map((_, i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full transition-all ${i === step ? "w-6 bg-gold" : "w-1.5 bg-border"}`}
            />
          ))}
        </div>

        <DialogFooter className="flex-row sm:justify-between gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)} className="text-muted-foreground">
            Ver mais tarde
          </Button>
          <div className="flex gap-2">
            {step > 0 && (
              <Button variant="outline" onClick={() => setStep((s) => s - 1)}>
                Voltar
              </Button>
            )}
            {isLast ? (
              <Button onClick={finish}>Concluir guia</Button>
            ) : (
              <Button onClick={() => setStep((s) => s + 1)}>Próximo</Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
