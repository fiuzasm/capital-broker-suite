import * as reactExports from "react";
import { Link } from "@tanstack/react-router";
import { BrandLogo } from "@/components/BrandLogo";
function TermsPage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <Link to="/seja-parceiro">
            <BrandLogo variant="auto" className="h-6" />
          </Link>
          <Link
            to="/seja-parceiro"
            className="text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            Voltar ao site
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-12">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">Termos de Uso</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {"Última atualização: "}
          {new Date().toLocaleDateString("pt-BR")}
        </p>
        <div className="prose prose-sm mt-8 max-w-none space-y-6 text-foreground/85 dark:prose-invert">
          <section>
            <h2 className="text-lg font-semibold text-foreground">1. Aceitação</h2>
            <p>
              Ao acessar sites, formulários, conteúdos ou plataforma da Ferreira Costa Capital, você
              concorda com estes Termos de Uso e com a Política de Privacidade.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-foreground">2. Atuação da empresa</h2>
            <p>
              A Ferreira Costa Capital atua na originação, intermediação, estruturação e
              acompanhamento de oportunidades de crédito junto a instituições financeiras parceiras.
              Não somos instituição bancária e não concedemos crédito diretamente.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-foreground">3. Condições das operações</h2>
            <p>
              Aprovação, taxas, valores, prazos, garantias e demais condições comerciais são
              definidos exclusivamente pelas instituições financeiras responsáveis, após análise
              cadastral, financeira, documental e da garantia. Nenhuma informação do site constitui
              promessa de aprovação, liberação de crédito ou remuneração.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-foreground">4. Uso adequado</h2>
            <p>
              O usuário deve fornecer informações verdadeiras, utilizar os canais de forma lícita e
              não praticar atos que prejudiquem a segurança, disponibilidade ou integridade dos
              serviços.
            </p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-foreground">5. Contato</h2>
            <p>
              Para dúvidas sobre estes termos, entre em contato pelo e-mail{" "}
              <a href="mailto:contato@ferreiracostacapital.com">contato@ferreiracostacapital.com</a>
              .
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
export { TermsPage };
