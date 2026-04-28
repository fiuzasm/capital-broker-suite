import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Building2, Shield, TrendingUp, Lock } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";

export const Route = createFileRoute("/login")({ component: LoginPage });

function LoginPage() {
  const [loading, setLoading] = useState(false);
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
      <div className="hidden lg:flex lg:w-1/2 gradient-hero bg-mesh-primary relative overflow-hidden">
        {/* Decorative blobs */}
        <div className="absolute -top-40 -left-32 h-[28rem] w-[28rem] rounded-full bg-gold/10 blur-3xl" aria-hidden />
        <div className="absolute -bottom-32 -right-20 h-[26rem] w-[26rem] rounded-full bg-primary-light/30 blur-3xl" aria-hidden />
        {/* Subtle grid */}
        <div className="absolute inset-0 opacity-[0.04]" style={{
          backgroundImage: "linear-gradient(oklch(1 0 0) 1px, transparent 1px), linear-gradient(90deg, oklch(1 0 0) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
        }} aria-hidden />
        <div className="relative z-10 flex flex-col justify-between p-12 text-primary-foreground w-full">
          <div className="flex items-center gap-3 animate-float-up">
            <div className="h-12 w-12 rounded-xl gradient-gold flex items-center justify-center font-bold text-gold-foreground shadow-gold ring-1 ring-gold/40">FC</div>
            <div>
              <div className="font-bold text-lg leading-tight">Ferreira Costa</div>
              <div className="text-xs text-gold tracking-[0.2em] uppercase">Capital</div>
            </div>
          </div>

          <div className="space-y-6">
            <h1 className="text-4xl font-bold text-balance">Gestão premium de crédito com garantia de imóvel</h1>
            <p className="text-primary-foreground/80 text-lg max-w-md">Plataforma integrada para corretores, gerentes e administradores acompanharem todo o ciclo da operação.</p>

            <div className="grid grid-cols-1 gap-4 pt-4 max-w-md">
              <Feature icon={<Building2 className="h-5 w-5" />} title="Funil comercial completo" desc="Do lead à liberação do crédito" />
              <Feature icon={<TrendingUp className="h-5 w-5" />} title="Performance em tempo real" desc="Ranking, comissões e relatórios" />
              <Feature icon={<Shield className="h-5 w-5" />} title="Segurança bancária" desc="Controle granular por papel" />
            </div>
          </div>

          <div className="text-xs text-primary-foreground/60">© {new Date().getFullYear()} Ferreira Costa Capital. Todos os direitos reservados.</div>
        </div>
      </div>

      {/* Right: Auth form */}
      <div className="flex-1 flex items-center justify-center p-6 bg-mesh-soft relative">
        <div className="absolute top-10 right-10 h-72 w-72 rounded-full bg-gold/5 blur-3xl pointer-events-none" aria-hidden />
        <div className="w-full max-w-md">
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <div className="h-10 w-10 rounded-lg gradient-gold flex items-center justify-center font-bold text-gold-foreground">FC</div>
            <div className="font-bold">Ferreira Costa Capital</div>
          </div>

          <Card className="relative p-8 shadow-lift border-border/60 ribbon-gold animate-float-up overflow-hidden bg-gradient-to-br from-card to-secondary/40">
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-primary">Acesso à Plataforma</h2>
              <p className="text-sm text-muted-foreground mt-1">Entre com suas credenciais corporativas</p>
            </div>

            <Tabs defaultValue="login">
              <TabsList className="grid w-full grid-cols-2 mb-6">
                <TabsTrigger value="login">Entrar</TabsTrigger>
                <TabsTrigger value="signup">Criar conta</TabsTrigger>
              </TabsList>

              <TabsContent value="login">
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <Label htmlFor="email">E-mail</Label>
                    <Input id="email" name="email" type="email" required placeholder="seu@email.com" autoComplete="email" />
                  </div>
                  <div>
                    <Label htmlFor="password">Senha</Label>
                    <Input id="password" name="password" type="password" required placeholder="••••••••" autoComplete="current-password" />
                  </div>
                  <Button type="submit" disabled={loading} className="w-full gradient-primary text-primary-foreground hover:opacity-95 shadow-elegant">
                    <Lock className="h-4 w-4 mr-2" /> {loading ? "Entrando..." : "Entrar com segurança"}
                  </Button>
                </form>
              </TabsContent>

              <TabsContent value="signup">
                <form onSubmit={handleSignup} className="space-y-4">
                  <div>
                    <Label htmlFor="sname">Nome completo</Label>
                    <Input id="sname" required value={signupName} onChange={(e) => setSignupName(e.target.value)} placeholder="Seu nome" />
                  </div>
                  <div>
                    <Label htmlFor="semail">E-mail</Label>
                    <Input id="semail" type="email" required value={signupEmail} onChange={(e) => setSignupEmail(e.target.value)} />
                  </div>
                  <div>
                    <Label htmlFor="spassword">Senha</Label>
                    <Input id="spassword" type="password" required minLength={8} value={signupPassword} onChange={(e) => setSignupPassword(e.target.value)} placeholder="Mínimo 8 caracteres" />
                  </div>
                  <Button type="submit" disabled={loading} className="w-full gradient-primary text-primary-foreground shadow-elegant">
                    {loading ? "Criando..." : "Criar conta de corretor"}
                  </Button>
                  <p className="text-xs text-muted-foreground text-center">Sua conta passará por <strong>aprovação do administrador</strong> antes de liberar o acesso. Papel inicial: <strong>Corretor</strong>.</p>
                </form>
              </TabsContent>
            </Tabs>
          </Card>

          <p className="text-xs text-center text-muted-foreground mt-6">
            <Link to="/" className="hover:text-primary">← Voltar</Link>
          </p>
        </div>
      </div>
    </div>
  );
}

function Feature({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="h-9 w-9 rounded-lg bg-gold/15 text-gold flex items-center justify-center flex-shrink-0">{icon}</div>
      <div>
        <div className="font-semibold text-sm">{title}</div>
        <div className="text-xs text-primary-foreground/70">{desc}</div>
      </div>
    </div>
  );
}
