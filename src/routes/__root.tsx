import { Outlet, createRootRoute, HeadContent, Scripts, Link } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/hooks/useAuth";
import { ThemeProvider } from "@/hooks/useTheme";

import appCss from "../styles.css?url";

const publicOrigin = import.meta.env.VITE_PUBLIC_ORIGIN;
const socialImage =
  (typeof publicOrigin === "string" && /^https:\/\/[a-z0-9.-]+(?::[0-9]+)?$/i.test(publicOrigin)
    ? publicOrigin
    : "") + "/images/ferreira-costa-capital-social.png";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false } },
});

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <div className="mx-auto mb-4 inline-flex h-14 w-14 items-center justify-center rounded-full gradient-gold shadow-gold">
          <span className="text-2xl font-bold text-gold-foreground">Ferreira Costa Capital</span>
        </div>
        <h1 className="text-7xl font-bold text-primary">404</h1>
        <h2 className="mt-2 text-xl font-semibold">Página não encontrada</h2>
        <p className="mt-2 text-sm text-muted-foreground">A página que você procura não existe ou foi movida.</p>
        <div className="mt-6">
          <Link to="/" className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-light transition-colors">
            Voltar ao início
          </Link>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#F5B301" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "Ferreira Costa Capital" },
      { name: "mobile-web-app-capable", content: "yes" },
      { title: "Ferreira Costa Capital — CRM de Crédito com Garantia de Imóvel" },
      { name: "description", content: "Plataforma premium de gestão de corretores, leads e propostas de crédito com garantia de imóvel." },
      { property: "og:title", content: "Ferreira Costa Capital — CRM de Crédito com Garantia de Imóvel" },
      { name: "twitter:title", content: "Ferreira Costa Capital — CRM de Crédito com Garantia de Imóvel" },
      { property: "og:description", content: "Plataforma premium de gestão de corretores, leads e propostas de crédito com garantia de imóvel." },
      { name: "twitter:description", content: "Plataforma premium de gestão de corretores, leads e propostas de crédito com garantia de imóvel." },
      { property: "og:image", content: socialImage },
      { property: "og:image:alt", content: "Ferreira Costa Capital" },
      { name: "twitter:image", content: socialImage },
      { name: "twitter:image:alt", content: "Ferreira Costa Capital" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:type", content: "website" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icons/icon-192.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Fraunces:opsz,wght@9..144,500;9..144,600&display=swap" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head><HeadContent /></head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <Outlet />
          <Toaster richColors position="top-right" />
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
