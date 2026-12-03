import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  Shield,
  Lock,
  ArrowRight,
  Mail,
  KeyRound,
  User as UserIcon,
  CheckCircle2,
  Eye,
  EyeOff,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";

export const Route = createFileRoute("/login")({
  validateSearch: (search): { recover?: boolean } => ({
    recover: search.recover === true || search.recover === "true" ? true : undefined,
  }),
  component: LoginPage,
});

function LoginPage() {
  const [loading, setLoading] = useState(false);
  const [showLoginPwd, setShowLoginPwd] = useState(false);
  const [showSignupPwd, setShowSignupPwd] = useState(false);
  const [signupName, setSignupName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const { recover } = Route.useSearch();
  const [forgotOpen, setForgotOpen] = useState(recover === true);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);

  async function handleForgot(e: FormEvent) {
    e.preventDefault();
    const email = forgotEmail.trim();
    if (!email) return toast.error("Informe seu e-mail.");
    setForgotLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setForgotLoading(false);
    if (error) {
      toast.error("Não foi possível enviar", { description: error.message });
      return;
    }
    toast.success("E-mail enviado!", {
      description: "Se a conta existir, você receberá um link para redefinir a senha em instantes.",
      duration: 7000,
    });
    setForgotOpen(false);
    setForgotEmail("");
  }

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
      const { data: active, error: accessError } = await supabase.rpc("is_operational_user");
      if (!profile || accessError || active !== true) {
        await supabase.auth.signOut();
        toast.error(
          "Não foi possível confirmar seu acesso. Tente novamente ou fale com um administrador.",
        );
        setLoading(false);
        return;
      }
      toast.success("Bem-vindo de volta!");
      // Hard redirect garante que o guard rode com a sessão já persistida
      window.location.href = "/dashboard";
    } catch {
      await supabase.auth.signOut();
      toast.error("Não foi possível entrar. Tente novamente.");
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
      description:
        "Sua conta está aguardando aprovação de um administrador. Você poderá entrar assim que for aprovado.",
      duration: 8000,
    });
    setSignupName("");
    setSignupEmail("");
    setSignupPassword("");
  }

  return (
    <div className="min-h-screen flex bg-background">
      {/* Left: Brand panel — minimal */}
      <div className="hidden lg:flex lg:w-[48%] xl:w-1/2 gradient-hero relative overflow-hidden border-r border-border">
        <div
          className="absolute -top-32 -left-24 h-[24rem] w-[24rem] rounded-full bg-gold/12 blur-3xl"
          aria-hidden
        />
        <div
          className="absolute -bottom-32 -right-20 h-[22rem] w-[22rem] rounded-full bg-gold/8 blur-3xl"
          aria-hidden
        />

        <div className="relative z-10 flex flex-col justify-between p-12 xl:p-16 text-foreground w-full">
          <BrandLogo variant="auto" className="h-6 animate-float-up" />

          <div className="space-y-6 max-w-lg animate-float-up">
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
            <p className="text-muted-foreground text-[15px] max-w-md leading-relaxed">
              Do lead à liberação — em uma única plataforma.
            </p>
          </div>

          <div className="text-xs text-muted-foreground">
            © {new Date().getFullYear()} Ferreira Costa Capital
          </div>
        </div>
      </div>

      {/* Right: Auth form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 bg-mesh-soft relative">
        <div
          className="absolute top-10 right-10 h-72 w-72 rounded-full bg-gold/5 blur-3xl pointer-events-none"
          aria-hidden
        />
        <div
          className="absolute bottom-10 left-10 h-64 w-64 rounded-full bg-primary/5 blur-3xl pointer-events-none"
          aria-hidden
        />

        <div className="w-full max-w-[420px] relative">
          <div className="lg:hidden flex justify-center mb-8">
            <BrandLogo variant="auto" className="h-6" />
          </div>

          <Card className="relative p-8 sm:p-10 shadow-lift border-border/60 ribbon-gold animate-float-up overflow-hidden bg-card/95 backdrop-blur">
            <div className="mb-7">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-success/10 border border-success/20 px-2.5 py-0.5 text-[10px] font-semibold text-success uppercase tracking-wider mb-4">
                <span className="h-1.5 w-1.5 rounded-full bg-success animate-pulse" />
                Conexão segura
              </div>
              <h2 className="text-[26px] font-bold text-primary tracking-[-0.02em]">
                Acesso à Plataforma
              </h2>
              <p className="text-sm text-muted-foreground mt-1.5">
                Entre com suas credenciais corporativas
              </p>
            </div>

            <Tabs defaultValue="login">
              <TabsList className="grid w-full grid-cols-2 mb-7 h-11 p-1 bg-secondary/70">
                <TabsTrigger value="login" className="text-sm h-9">
                  Entrar
                </TabsTrigger>
                <TabsTrigger value="signup" className="text-sm h-9">
                  Criar conta
                </TabsTrigger>
              </TabsList>

              <TabsContent value="login">
                <form method="post" onSubmit={handleLogin} className="space-y-5">
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="email"
                      className="text-xs font-semibold text-foreground/80 uppercase tracking-wider"
                    >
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
                      <Label
                        htmlFor="password"
                        className="text-xs font-semibold text-foreground/80 uppercase tracking-wider"
                      >
                        Senha
                      </Label>
                      <button
                        type="button"
                        className="text-[11px] font-medium text-muted-foreground hover:text-primary transition-colors"
                        onClick={() => setForgotOpen(true)}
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
                        {showLoginPwd ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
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
                    <Label
                      htmlFor="sname"
                      className="text-xs font-semibold text-foreground/80 uppercase tracking-wider"
                    >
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
                    <Label
                      htmlFor="semail"
                      className="text-xs font-semibold text-foreground/80 uppercase tracking-wider"
                    >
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
                    <Label
                      htmlFor="spassword"
                      className="text-xs font-semibold text-foreground/80 uppercase tracking-wider"
                    >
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
                        {showSignupPwd ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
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
                    Sua conta passará por{" "}
                    <strong className="text-foreground">aprovação do administrador</strong> antes de
                    liberar o acesso. Papel inicial:{" "}
                    <strong className="text-foreground">Corretor</strong>.
                  </div>
                </form>
              </TabsContent>
            </Tabs>
          </Card>

          <p className="text-xs text-center text-muted-foreground mt-6 flex items-center justify-center gap-3">
            <a
              href="https://ferreiracostacapital.com"
              className="inline-flex items-center gap-1 hover:text-primary transition-colors"
            >
              ← Voltar para o site
            </a>
            <span aria-hidden>·</span>
            <Link to="/privacidade" className="hover:text-primary transition-colors">
              Política de Privacidade
            </Link>
          </p>
        </div>
      </div>

      <Dialog open={forgotOpen} onOpenChange={setForgotOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Recuperar senha</DialogTitle>
            <DialogDescription>
              Informe o e-mail da sua conta. Enviaremos um link para você criar uma nova senha.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleForgot} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label
                htmlFor="forgot-email"
                className="text-xs font-semibold uppercase tracking-wider"
              >
                E-mail
              </Label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  id="forgot-email"
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className="h-11 pl-10"
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setForgotOpen(false)}>
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={forgotLoading}
                className="gradient-primary text-primary-foreground"
              >
                {forgotLoading ? "Enviando..." : "Enviar link"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
