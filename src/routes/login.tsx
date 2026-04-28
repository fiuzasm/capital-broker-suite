import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  Building2,
  Shield,
  TrendingUp,
  Lock,
  ArrowRight,
  Mail,
  KeyRound,
  User as UserIcon,
  CheckCircle2,
  Eye,
  EyeOff,
  Sparkles,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";

export const Route = createFileRoute("/login")({ component: LoginPage });

function LoginPage() {
  const [loading, setLoading] = useState(false);
  const [showLoginPwd, setShowLoginPwd] = useState(false);
  const [showSignupPwd, setShowSignupPwd] = useState(false);
  const [signupName, setSignupName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const formData = new FormData(form);
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");

    if (!email || !password) {
      toast.error("Preencha e-mail e senha para entrar.");
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        toast.error("Falha no login", { description: error.message });
        setLoading(false);
        return;
      }
      // Verifica aprovação (não bloqueia em caso de erro de rede)
      const { data: profile } = await supabase
        .from("profiles")
        .select("approval_status")
        .eq("id", data.user.id)
        .maybeSingle();
      if (profile?.approval_status === "pending") {
        await supabase.auth.signOut();
        toast.warning("Conta aguardando aprovação", {
          description: "Um administrador precisa aprovar seu acesso.",
        });
        setLoading(false);
        return;
      }
      if (profile?.approval_status === "rejected") {
        await supabase.auth.signOut();
        toast.error("Acesso negado", {
          description: "Sua conta foi recusada. Entre em contato com o administrador.",
        });
        setLoading(false);
        return;
      }
      toast.success("Bem-vindo de volta!");
      // Hard redirect garante que o guard rode com a sessão já persistida
      window.location.href = "/dashboard";
    } catch (err) {
      console.error("[login] erro inesperado", err);
      toast.error("Erro inesperado", { description: String(err) });
      setLoading(false);
    }
  }

  async function handleSignup(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    const { error } = await supabase.auth.signUp({
      email: signupEmail,
      password: signupPassword,
      options: {
        data: { full_name: signupName },
        emailRedirectTo: `${window.location.origin}/login`,
      },
    });
    // garantir que a sessão criada automaticamente seja encerrada — usuário só entra após aprovação
    await supabase.auth.signOut();
    setLoading(false);
    if (error) {
      toast.error("Falha no cadastro", { description: error.message });
      return;
    }
    toast.success("Cadastro recebido!", {
      description: "Sua conta está aguardando aprovação de um administrador. Você poderá entrar assim que for aprovado.",
      duration: 8000,
    });
    setSignupName("");
    setSignupEmail("");
    setSignupPassword("");
  }

  return (
    <div className="min-h-screen flex bg-background">
      {/* Left: Brand panel */}
      <div className="hidden lg:flex lg:w-[55%] xl:w-1/2 gradient-hero bg-mesh-soft relative overflow-hidden border-r border-border">
        {/* Decorative glows */}
        <div className="absolute -top-40 -left-32 h-[28rem] w-[28rem] rounded-full bg-gold/15 blur-3xl" aria-hidden />
        <div className="absolute -bottom-32 -right-20 h-[26rem] w-[26rem] rounded-full bg-gold/10 blur-3xl" aria-hidden />
        <div
          className="absolute inset-0 opacity-[0.025] pointer-events-none"
          style={{
            backgroundImage:
              "linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)",
            backgroundSize: "48px 48px",
            color: "var(--foreground)",
          }}
          aria-hidden
        />

        <div className="relative z-10 flex flex-col justify-between p-12 xl:p-16 text-foreground w-full">
          {/* Top: Logo */}
          <div className="flex flex-col gap-3 animate-float-up">
            <BrandLogo variant="dark" className="h-9" />
            <div className="flex items-center gap-2 pl-px">
              <span className="h-px w-6 bg-gold/60" aria-hidden />
              <span className="text-[10px] text-muted-foreground tracking-[0.32em] uppercase font-semibold">
                Crédito com Garantia de Imóvel
              </span>
            </div>
          </div>

          {/* Middle: Headline */}
          <div className="space-y-8 max-w-xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-card/70 backdrop-blur border border-border/70 px-3 py-1 text-[11px] font-medium text-muted-foreground shadow-card">
              <Sparkles className="h-3 w-3 text-gold" />
              Plataforma proprietária Ferreira Costa
            </div>

            <h1 className="text-[44px] xl:text-[52px] leading-[1.05] font-semibold tracking-[-0.03em] text-balance text-foreground">
              Gestão{" "}
              <span className="relative inline-block">
                premium
                <span
                  className="absolute -bottom-1 left-0 right-0 h-[8px] bg-gold/40 -z-10 rounded-sm"
                  aria-hidden
                />
              </span>{" "}
              de crédito com garantia de imóvel.
            </h1>

            <p className="text-muted-foreground text-[16px] max-w-md leading-relaxed">
              Plataforma integrada para corretores, gerentes e administradores
              acompanharem todo o ciclo da operação — do lead à liberação.
            </p>

            <div className="grid grid-cols-1 gap-3 pt-2 max-w-md">
              <Feature
                icon={<Building2 className="h-[18px] w-[18px]" />}
                title="Funil comercial completo"
                desc="Do lead à liberação do crédito"
              />
              <Feature
                icon={<TrendingUp className="h-[18px] w-[18px]" />}
                title="Performance em tempo real"
                desc="Ranking, comissões e relatórios"
              />
              <Feature
                icon={<Shield className="h-[18px] w-[18px]" />}
                title="Segurança bancária"
                desc="Controle granular por papel e auditoria"
              />
            </div>
          </div>

          {/* Bottom: Stats + footer */}
          <div className="space-y-6">
            <div className="grid grid-cols-3 gap-6 max-w-md border-t border-border/70 pt-6">
              <Stat value="R$ 2,1bi+" label="originados" />
              <Stat value="98%" label="aprovação" />
              <Stat value="24h" label="resposta média" />
            </div>
            <div className="text-xs text-muted-foreground">
              © {new Date().getFullYear()} Ferreira Costa Capital. Todos os direitos reservados.
            </div>
          </div>
        </div>
      </div>

      {/* Right: Auth form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 bg-mesh-soft relative">
        <div className="absolute top-10 right-10 h-72 w-72 rounded-full bg-gold/5 blur-3xl pointer-events-none" aria-hidden />
        <div className="absolute bottom-10 left-10 h-64 w-64 rounded-full bg-primary/5 blur-3xl pointer-events-none" aria-hidden />

        <div className="w-full max-w-[420px] relative">
          <div className="lg:hidden flex justify-center mb-8">
            <BrandLogo variant="dark" className="h-8" />
          </div>

          <Card className="relative p-8 sm:p-10 shadow-lift border-border/60 ribbon-gold animate-float-up overflow-hidden bg-card/95 backdrop-blur">
            <div className="mb-7">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-success/10 border border-success/20 px-2.5 py-0.5 text-[10px] font-semibold text-success uppercase tracking-wider mb-4">
                <span className="h-1.5 w-1.5 rounded-full bg-success animate-pulse" />
                Conexão segura
              </div>
              <h2 className="text-[26px] font-bold text-primary tracking-[-0.02em]">Acesso à Plataforma</h2>
              <p className="text-sm text-muted-foreground mt-1.5">
                Entre com suas credenciais corporativas
              </p>
            </div>

            <Tabs defaultValue="login">
              <TabsList className="grid w-full grid-cols-2 mb-7 h-11 p-1 bg-secondary/70">
                <TabsTrigger value="login" className="text-sm h-9">Entrar</TabsTrigger>
                <TabsTrigger value="signup" className="text-sm h-9">Criar conta</TabsTrigger>
              </TabsList>

              <TabsContent value="login">
                <form onSubmit={handleLogin} className="space-y-5">
                  <div className="space-y-1.5">
                    <Label htmlFor="email" className="text-xs font-semibold text-foreground/80 uppercase tracking-wider">
                      E-mail corporativo
                    </Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                      <Input
                        id="email"
                        name="email"
                        type="email"
                        required
                        placeholder="seu@email.com"
                        autoComplete="email"
                        className="h-11 pl-10 bg-background/60"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="password" className="text-xs font-semibold text-foreground/80 uppercase tracking-wider">
                        Senha
                      </Label>
                      <button
                        type="button"
                        className="text-[11px] font-medium text-muted-foreground hover:text-primary transition-colors"
                        onClick={() => toast.info("Solicite a redefinição ao administrador.")}
                      >
                        Esqueci minha senha
                      </button>
                    </div>
                    <div className="relative">
                      <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                      <Input
                        id="password"
                        name="password"
                        type={showLoginPwd ? "text" : "password"}
                        required
                        placeholder="••••••••"
                        autoComplete="current-password"
                        className="h-11 pl-10 pr-10 bg-background/60"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPwd((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                        aria-label={showLoginPwd ? "Ocultar senha" : "Mostrar senha"}
                      >
                        {showLoginPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={loading}
                    className="group w-full h-11 gradient-primary text-primary-foreground hover:opacity-95 shadow-elegant font-semibold text-sm"
                  >
                    <Lock className="h-4 w-4 mr-2" />
                    {loading ? "Entrando..." : "Entrar com segurança"}
                    <ArrowRight className="h-4 w-4 ml-2 transition-transform group-hover:translate-x-0.5" />
                  </Button>

                  <div className="flex items-center justify-center gap-4 pt-2 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Shield className="h-3 w-3 text-success" /> SSL 256-bit
                    </span>
                    <span className="h-1 w-1 rounded-full bg-border" />
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3 text-success" /> LGPD
                    </span>
                  </div>
                </form>
              </TabsContent>

              <TabsContent value="signup">
                <form onSubmit={handleSignup} className="space-y-5">
                  <div className="space-y-1.5">
                    <Label htmlFor="sname" className="text-xs font-semibold text-foreground/80 uppercase tracking-wider">
                      Nome completo
                    </Label>
                    <div className="relative">
                      <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                      <Input
                        id="sname"
                        required
                        value={signupName}
                        onChange={(e) => setSignupName(e.target.value)}
                        placeholder="Seu nome completo"
                        className="h-11 pl-10 bg-background/60"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="semail" className="text-xs font-semibold text-foreground/80 uppercase tracking-wider">
                      E-mail
                    </Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                      <Input
                        id="semail"
                        type="email"
                        required
                        value={signupEmail}
                        onChange={(e) => setSignupEmail(e.target.value)}
                        placeholder="seu@email.com"
                        className="h-11 pl-10 bg-background/60"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="spassword" className="text-xs font-semibold text-foreground/80 uppercase tracking-wider">
                      Senha
                    </Label>
                    <div className="relative">
                      <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                      <Input
                        id="spassword"
                        type={showSignupPwd ? "text" : "password"}
                        required
                        minLength={8}
                        value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        placeholder="Mínimo 8 caracteres"
                        className="h-11 pl-10 pr-10 bg-background/60"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSignupPwd((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                        aria-label={showSignupPwd ? "Ocultar senha" : "Mostrar senha"}
                      >
                        {showSignupPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full h-11 gradient-primary text-primary-foreground shadow-elegant font-semibold text-sm"
                  >
                    {loading ? "Criando..." : "Criar conta de corretor"}
                  </Button>
                  <div className="rounded-lg bg-gold/8 border border-gold/25 p-3 text-[11px] leading-relaxed text-foreground/80">
                    Sua conta passará por <strong className="text-foreground">aprovação do administrador</strong> antes de liberar o acesso. Papel inicial: <strong className="text-foreground">Corretor</strong>.
                  </div>
                </form>
              </TabsContent>
            </Tabs>
          </Card>

          <p className="text-xs text-center text-muted-foreground mt-6">
            <Link to="/" className="inline-flex items-center gap-1 hover:text-primary transition-colors">
              ← Voltar para o site
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

function Feature({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="group flex items-start gap-3 rounded-xl border border-transparent hover:border-border/60 hover:bg-card/50 p-2.5 -mx-2.5 transition-all">
      <div className="h-10 w-10 rounded-lg bg-gradient-to-br from-gold/25 to-gold/10 ring-1 ring-gold/30 text-foreground flex items-center justify-center flex-shrink-0 shadow-sm">
        {icon}
      </div>
      <div className="pt-0.5">
        <div className="font-semibold text-[14px] text-foreground leading-tight">{title}</div>
        <div className="text-xs text-muted-foreground mt-0.5">{desc}</div>
      </div>
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <div className="text-xl font-bold text-foreground tracking-[-0.02em]">{value}</div>
      <div className="text-[10px] text-muted-foreground uppercase tracking-[0.18em] mt-0.5 font-medium">
        {label}
      </div>
    </div>
  );
}
