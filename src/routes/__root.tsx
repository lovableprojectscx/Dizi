import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { trackPageView } from "@/lib/meta-pixel";
import { isTopMobileToasterRoute } from "@/lib/utils";

import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  if (!error) return false;

  const msg = (
    typeof error === "string"
      ? error
      : (error as any)?.message || (error as any)?.toString?.() || ""
  ).toLowerCase();

  const name = ((error as any)?.name || "").toLowerCase();

  return (
    name === "chunkloaderror" ||
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network error") ||
    msg.includes("network request failed") ||
    msg.includes("load failed") ||
    msg.includes("loading chunk") ||
    msg.includes("dynamically imported module") ||
    msg.includes("importing a module script failed") ||
    msg.includes("err_internet_disconnected") ||
    msg.includes("err_connection_")
  );
}

export function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  const isNetwork = isNetworkError(error);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Esta página no pudo cargarse
        </h1>
        {isNetwork ? (
          <>
            <p className="mt-2 text-sm text-muted-foreground leading-normal">
              No pudimos conectar con el servidor o cargar los recursos necesarios. Revisa tu conexión a internet.
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground/60">
              Si estás en Wi-Fi de Claro/Movistar, intenta desactivarlo y usar tus datos móviles.
            </p>
          </>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground leading-normal">
            Algo falló al cargar esta página. Toca Reintentar; si sigue pasando, escríbenos.
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={async () => {
              try {
                const { useApp } = await import("@/lib/store");
                await useApp.getState().fetchData(true);
              } catch {}
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Reintentar
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Ir al inicio
          </a>
        </div>
      </div>
    </div>
  );
}

const SITE_URL = "https://dizi.idenza.site";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Dizi — Catálogos Digitales para MYPEs Peruanas" },
      {
        name: "description",
        content:
          "Crea tu catálogo digital en 2 minutos y vende por WhatsApp. La plataforma de catálogos web para MYPEs del Perú. Sin descargas, 100% móvil.",
      },
      {
        name: "keywords",
        content:
          "catálogo digital, catálogo online, vender por WhatsApp, MYPE Perú, tienda virtual, catálogo web, digitalizar negocio",
      },
      { name: "author", content: "Dizi" },
      { name: "robots", content: "index, follow" },
      // Open Graph
      { property: "og:type", content: "website" },
      { property: "og:url", content: SITE_URL },
      { property: "og:title", content: "Dizi — Catálogos Digitales para MYPEs Peruanas" },
      {
        property: "og:description",
        content:
          "Crea tu catálogo digital en 2 minutos y vende por WhatsApp. Sin descargas, 100% móvil.",
      },
      { property: "og:image", content: `${SITE_URL}/images/og-image.png` },
      { property: "og:locale", content: "es_PE" },
      { property: "og:site_name", content: "Dizi" },
      // Twitter Card
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@DiziPeru" },
      { name: "twitter:title", content: "Dizi — Catálogos Digitales para MYPEs Peruanas" },
      {
        name: "twitter:description",
        content: "Crea tu catálogo digital en 2 minutos y vende por WhatsApp.",
      },
      { name: "twitter:image", content: `${SITE_URL}/images/og-image.png` },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      {
        rel: "icon",
        type: "image/png",
        href: "/images/favicon-32.png",
      },
      {
        rel: "apple-touch-icon",
        href: "/images/apple-touch-icon.png",
      },
      {
        rel: "canonical",
        href: SITE_URL,
      },
    ],
  }),
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const lastTrackedPathRef = useRef<string | null>(null);

  useEffect(() => {
    if (lastTrackedPathRef.current === pathname) return;
    lastTrackedPathRef.current = pathname;
    trackPageView(pathname);
  }, [pathname]);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Outlet />
        <Toaster topOnMobile={isTopMobileToasterRoute(pathname)} />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
