import { createFileRoute, Link } from "@tanstack/react-router";
import { BrandLogo } from "@/components/BrandLogo";

export const Route = createFileRoute("/privacidade")({
  component: PrivacyPage,
  head: () => ({
    meta: [
      { title: "Política de Privacidade — Ferreira Costa Capital" },
      { name: "description", content: "Política de privacidade e tratamento de dados pessoais conforme a LGPD." },
    ],
  }),
});

function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link to="/login"><BrandLogo variant="auto" className="h-6" /></Link>
          <Link to="/login" className="text-sm text-muted-foreground hover:text-foreground transition-colors">← Voltar ao login</Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-12">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">Política de Privacidade</h1>
        <p className="text-sm text-muted-foreground mt-2">Última atualização: {new Date().toLocaleDateString("pt-BR")}</p>

        <div className="prose prose-sm dark:prose-invert max-w-none mt-8 space-y-6 text-foreground/85">
          <section>
            <h2 className="text-lg font-semibold text-foreground">1. Quem somos</h2>
            <p>A Ferreira Costa Capital opera esta plataforma de gestão de crédito com garantia de imóvel destinada à atuação interna de corretores, gerentes e administradores.</p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-foreground">2. Dados que coletamos</h2>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Dados de cadastro:</strong> nome, e-mail, telefone, cidade.</li>
              <li><strong>Dados de leads:</strong> informações de clientes (PF/PJ) e imóveis fornecidos pelo corretor para análise de crédito.</li>
              <li><strong>Documentos:</strong> arquivos enviados para instrução do processo, armazenados de forma segura e privada.</li>
              <li><strong>Dados de uso:</strong> registros de acesso (data, IP, navegador) usados para auditoria e segurança.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-foreground">3. Base legal e finalidade</h2>
            <p>O tratamento ocorre com base no <strong>cumprimento de obrigação contratual</strong> e <strong>legítimo interesse</strong> (art. 7º, V e IX da LGPD), exclusivamente para viabilizar a operação de crédito e a gestão comercial.</p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-foreground">4. Compartilhamento</h2>
            <p>Dados podem ser compartilhados com bancos parceiros estritamente para análise e formalização da operação. Não comercializamos dados pessoais.</p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-foreground">5. Segurança</h2>
            <p>Aplicamos controles de acesso por função (RBAC), criptografia em trânsito (TLS), bucket privado para documentos, registro de auditoria e autenticação multifator opcional para todos os usuários.</p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-foreground">6. Seus direitos (titular)</h2>
            <p>Conforme o art. 18 da LGPD, você pode solicitar acesso, correção, portabilidade ou exclusão dos seus dados. Usuários autenticados encontram a opção <strong>"Excluir meus dados"</strong> em <em>Configurações → Conta</em>.</p>
            <p>Solicitações são revisadas e aprovadas por um administrador. Após aprovação, os dados pessoais do titular são anonimizados; registros operacionais (leads, comissões) são mantidos pelos prazos legais aplicáveis.</p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-foreground">7. Contato do encarregado (DPO)</h2>
            <p>Para exercer seus direitos ou esclarecer dúvidas, fale com nosso encarregado por meio do canal interno disponibilizado pela Ferreira Costa Capital.</p>
          </section>
        </div>
      </main>
    </div>
  );
}
