/**
 * @file admin.tsx
 * @description Layout principal y guardia de autenticación para el panel de administración (/admin/*).
 * Valida la sesión activa del usuario con Supabase Auth antes de cargar cualquier vista hija,
 * provee la estructura visual con sidebar colapsable y barra inferior móvil.
 */

import { useState, useEffect } from "react";
import {
  createFileRoute,
  Outlet,
  Link,
  redirect,
  useRouterState,
  useRouter,
} from "@tanstack/react-router";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { useApp } from "@/lib/store";
import { Button } from "@/components/ui/button";
import {
  LogOut,
  Eye,
  Home,
  Package,
  Settings,
  ClipboardList,
  Link2,
  AlertTriangle,
  MoreHorizontal,
  Palette,
  Star,
  ExternalLink,
  LifeBuoy,
  ChevronRight,
  Users,
  Loader2,
  Sparkles,
  PauseCircle,
  Clock,
  BarChart3,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getEffectivePlan, PLANS } from "@/lib/types";
import { getStoreAccessState, useAppConfig, type AppConfigState } from "@/lib/access-state";
import {
  daysUntilSemillaFin,
  formatSemillaCountdown,
  formatSemillaFin,
  isSemillaNoticePending,
  shouldShowSemillaNotice,
} from "@/lib/semilla-notice";
import { SemillaNoticeDialog } from "@/components/admin/SemillaNoticeDialog";
import { BonoNavidenoDialog } from "@/components/admin/BonoNavidenoDialog";
import {
  isBienvenidaModalActive,
  preloadBonoNavidenoImage,
  shouldPreloadBonoNavideno,
} from "@/lib/bono-navideno";
import { supabase } from "@/lib/supabase";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { signOut } from "@/lib/auth";
import { CLOCK_SKEW_THRESHOLD_MS, checkClockSkew, getClockSkewState, subscribeClockSkew } from "@/lib/clock-skew";
import { SAVE_ERROR_MESSAGES } from "@/lib/save-errors";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { DIZI_SUPPORT_PHONE, buildWaUrl } from "@/lib/whatsapp";

/**
 * Ruta raíz del panel `/admin` con guardia de autenticación.
 * Redirige a `/login` si no existe sesión válida en Supabase ni en almacenamiento local.
 */
export const Route = createFileRoute("/admin")({
  beforeLoad: async () => {
    const { getActiveSession, getSessionSync } = await import("@/lib/auth");
    try {
      const session = await getActiveSession();
      if (!session) {
        throw redirect({ to: "/login" });
      }
    } catch (err) {
      // Si el error es una redirección intencional de TanStack Router, lo relanzamos
      if (err && typeof err === "object" && "to" in err) {
        throw err;
      }
      console.warn(
        "[admin beforeLoad] Falló la verificación de sesión en red, usando almacenamiento local:",
        err,
      );
      const session = getSessionSync();
      if (!session) {
        throw redirect({ to: "/login" });
      }
    }
  },
  component: AdminLayout,
});

/**
 * Componente Layout contenedor que envuelve todas las páginas del panel de administración.
 */
function AdminLayout() {
  const storeId = useApp((s) => s.currentStoreId);
  const stores = useApp((s) => s.stores);
  const fetchError = useApp((s) => s.fetchError);
  const sessionError = useApp((s) => s.sessionError);
  const clearSessionError = useApp((s) => s.clearSessionError);
  const fetchData = useApp((s) => s.fetchData);
  const [hasClockSkew, setHasClockSkew] = useState(() => getClockSkewState().hasSkew);
  const impersonating = useApp((s) => s.impersonatedBy);
  const stop = useApp((s) => s.stopImpersonation);
  const setStore = useApp((s) => s.setCurrentStore);
  const router = useRouter();
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isMoreInteractive, setIsMoreInteractive] = useState(false);
  const [, setSemillaDismissedTick] = useState(0);

  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const searchStr = useRouterState({ select: (r) => r.location.searchStr });
  const hasWelcomeModal = isBienvenidaModalActive(pathname, searchStr);

  useEffect(() => {
    if (!isMoreOpen) {
      setIsMoreInteractive(false);
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setIsMoreInteractive(true);
      return;
    }
    setIsMoreInteractive(false);
    const timer = window.setTimeout(() => setIsMoreInteractive(true), 260);
    return () => window.clearTimeout(timer);
  }, [isMoreOpen]);
  const isMoreActive =
    pathname === "/admin/metricas" ||
    pathname === "/admin/configuracion" ||
    pathname === "/admin/diseno" ||
    pathname === "/admin/vendedores" ||
    pathname === "/admin/plan" ||
    pathname === "/admin/reclamaciones" ||
    pathname.startsWith("/admin/ayuda");

  const isValidating = useApp((s) => s.isValidating);

  // RF-44.1 / RF-44.2 (SWR) + RF-64.1: Al entrar al panel, revalidar y medir desfase de reloj
  useEffect(() => {
    checkClockSkew();
    fetchData(true);
    const unsub = subscribeClockSkew((res) => setHasClockSkew(res.hasSkew));
    return unsub;
  }, [fetchData]);

  // RF-44.1: Al volver a la pestaña (visible), si pasaron más de 60 s, consultar de nuevo
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        checkClockSkew();
        const lastFetched = useApp.getState().lastFetched;
        if (!lastFetched || Date.now() - lastFetched > 60 * 1000) {
          fetchData(true);
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [fetchData]);

  useEffect(() => {
    if (stores.length > 0 && !storeId) {
      setStore(stores[0].id);
    }
  }, [stores, storeId, setStore]);

  const appConfig = useAppConfig();

  const store = stores.find((s) => s.id === storeId) ?? stores[0];
  const accessState = store ? getStoreAccessState(store, appConfig) : "activa";
  const showSemillaNotice = store ? shouldShowSemillaNotice(store, appConfig) : false;
  const semillaFinFormatted = formatSemillaFin(appConfig);
  const semillaDaysLeft = daysUntilSemillaFin(appConfig);
  const [isPhoneValid, setIsPhoneValid] = useState(true);

  // F70: Cargar libphonenumber bajo demanda después de montar el panel (una sola regla: validatePhone)
  useEffect(() => {
    if (!store) {
      setIsPhoneValid(true);
      return;
    }
    let cancelled = false;
    const countryIso = store.countryIso || "PE";
    const phone = store.phone;
    const runValidation = () => {
      void import("@/lib/phone")
        .then(({ validatePhone }) => {
          if (!cancelled) {
            setIsPhoneValid(validatePhone(countryIso, phone).ok);
          }
        })
        .catch(() => {
          // Si falla la carga del chunk, no mostrar falso banner rojo
        });
    };

    const ric = (window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    }).requestIdleCallback;
    const cic = (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;

    if (typeof ric === "function") {
      const idleId = ric(runValidation, { timeout: 1500 });
      return () => {
        cancelled = true;
        cic?.(idleId);
      };
    }

    const timerId = window.setTimeout(runValidation, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [store?.id, store?.countryIso, store?.phone]);

  // F69: Precargar el flyer apenas monta el panel si la tienda podría ser elegible
  const shouldPreloadBono = shouldPreloadBonoNavideno(store, appConfig, {
    impersonating: Boolean(impersonating),
    hasWelcomeModal,
    storeId,
  });

  useEffect(() => {
    if (shouldPreloadBono) {
      preloadBonoNavidenoImage();
    }
  }, [shouldPreloadBono]);

  const isClockSkewActive = hasClockSkew || sessionError === "clock_skew";
  const isSessionExpiredActive = !isClockSkewActive && sessionError === "session_expired";
  const isSemillaDialogPending = store ? isSemillaNoticePending(store, appConfig) : false;
  const bonoBlockedByHigherPriority =
    isClockSkewActive ||
    isSessionExpiredActive ||
    !store?.active ||
    Boolean(impersonating) ||
    isSemillaDialogPending ||
    hasWelcomeModal;

  const handleClockSkewOrLoginAction = async () => {
    if (isClockSkewActive) {
      const res = await checkClockSkew(fetch, CLOCK_SKEW_THRESHOLD_MS, true);
      setHasClockSkew(res.hasSkew);
      if (res.hasSkew) {
        toast.error(
          "La hora todavía no coincide. Revisa que 'hora automática' esté activada y vuelve a intentar.",
        );
      } else {
        clearSessionError();
        await fetchData(true);
        toast.success("¡Listo! Ya puedes guardar.");
      }
      return;
    }
    clearSessionError();
    await signOut().catch(() => {});
    router.navigate({ to: "/login" });
  };

  if (stores.length === 0) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background p-4 text-center">
        <div className="flex flex-col items-center gap-4 max-w-md">
          {isClockSkewActive || isSessionExpiredActive ? (
            <div
              data-testid={isClockSkewActive ? "banner-clock-skew" : "banner-session-expired"}
              className="flex flex-col items-center gap-4"
            >
              <div className="mx-auto w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center text-amber-700">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-xl font-bold">
                  {isClockSkewActive ? "Revisa la fecha y hora" : "Sesión vencida"}
                </h2>
                <p className="text-sm text-muted-foreground leading-normal">
                  {isClockSkewActive
                    ? SAVE_ERROR_MESSAGES.clock_skew
                    : SAVE_ERROR_MESSAGES.session_expired}
                </p>
              </div>
              <Button
                onClick={handleClockSkewOrLoginAction}
                className="mt-2 font-bold h-10 px-6"
              >
                {isClockSkewActive ? "Ya la corregí" : "Entrar de nuevo"}
              </Button>
            </div>
          ) : fetchError ? (
            <>
              <div className="mx-auto w-12 h-12 rounded-full bg-red-100 flex items-center justify-center text-red-600">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
                  />
                </svg>
              </div>
              <div className="space-y-1">
                <h2 className="text-xl font-bold">Error de Conexión</h2>
                <p className="text-sm text-muted-foreground leading-normal">
                  No se pudo conectar con el servidor. Si estás usando Wi-Fi de Movistar o Claro,
                  intenta desactivándolo y navegando con tus datos móviles (4G/5G).
                </p>
              </div>
              <Button
                onClick={async () => {
                  await fetchData(true);
                  router.invalidate();
                }}
                className="mt-2 font-bold h-10 px-6"
              >
                Reintentar
              </Button>
            </>
          ) : (
            <>
              <div className="h-12 w-12 border-4 border-primary border-t-transparent rounded-full animate-spin" />
              <div className="space-y-1">
                <h2 className="text-xl font-bold">Cargando panel...</h2>
                <p className="text-sm text-muted-foreground">Estamos preparando tu catálogo</p>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <SidebarProvider mobileBreakpoint={1024}>
      <div className="min-h-screen flex w-full">
        <AdminSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          {impersonating && (
            <div className="bg-amber-100 text-amber-900 text-xs sm:text-sm px-3 sm:px-4 py-2 flex items-center justify-between gap-2 shadow-sm relative z-30">
              <span className="flex items-center gap-1.5 sm:gap-2 leading-tight flex-1 min-w-0">
                <Eye className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                <span className="line-clamp-2 sm:truncate">
                  Viendo como <strong className="font-bold">{store?.name}</strong>{" "}
                  <span className="opacity-75 whitespace-nowrap">(modo soporte)</span>
                </span>
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  stop();
                }}
                asChild
                className="h-7 sm:h-8 px-2 sm:px-3 text-xs shrink-0 border-amber-300 hover:bg-amber-200 hover:text-amber-900 bg-amber-50"
              >
                <Link to="/super/tiendas">
                  <LogOut className="h-3 w-3 sm:mr-1.5" />
                  <span className="hidden sm:inline">Salir</span>
                  <span className="sm:hidden ml-1">Salir</span>
                </Link>
              </Button>
            </div>
          )}
          {(isClockSkewActive || isSessionExpiredActive) && (
            <div
              data-testid={isClockSkewActive ? "banner-clock-skew" : "banner-session-expired"}
              className="bg-amber-50 text-amber-950 border-b border-amber-300 text-xs sm:text-sm px-3 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-sm relative z-30"
            >
              <span className="flex items-start gap-2 leading-snug flex-1 min-w-0">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <span className="font-medium">
                  {isClockSkewActive
                    ? SAVE_ERROR_MESSAGES.clock_skew
                    : SAVE_ERROR_MESSAGES.session_expired}
                </span>
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={handleClockSkewOrLoginAction}
                className="h-8 font-bold text-xs shrink-0 border-amber-400 bg-white hover:bg-amber-100 text-amber-950 self-start sm:self-center"
              >
                {isClockSkewActive ? "Ya la corregí" : "Entrar de nuevo"}
              </Button>
            </div>
          )}
          {store && !isPhoneValid && (
            <div className="bg-red-50 text-red-900 border-b border-red-200 text-xs sm:text-sm px-3 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm relative z-30">
              <span className="flex items-start gap-2 leading-tight flex-1">
                <AlertTriangle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-red-800">
                    Tu número de WhatsApp no es válido: tus clientes no pueden enviarte pedidos
                  </p>
                  <p className="text-xs text-red-700">
                    Por favor actualiza tu número de WhatsApp para que tus clientes puedan contactarte y realizar pedidos.
                  </p>
                </div>
              </span>
              <Button
                size="sm"
                variant="destructive"
                asChild
                className="h-8 font-bold text-xs shrink-0 bg-red-600 hover:bg-red-700 text-white self-start sm:self-center"
              >
                <Link to="/admin/configuracion">
                  Ir a Configuración
                </Link>
              </Button>
            </div>
          )}
          {store && !store.active && (
            <div className="bg-red-50 text-red-900 border-b border-red-200 text-xs sm:text-sm px-3 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm relative z-30">
              <span className="flex items-start gap-2 leading-tight flex-1">
                <AlertTriangle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-red-800">
                    Tu catálogo digital está actualmente suspendido
                  </p>
                  <p className="text-xs text-red-700">
                    Tu tienda ha sido pausada temporalmente debido a inactividad.
                    Tu enlace original ha sido liberado, y actualmente tu catálogo está accesible
                    bajo el enlace de soporte temporal <code>/t/{store.slug}</code>.
                  </p>
                </div>
              </span>
              <Button
                size="sm"
                variant="destructive"
                asChild
                className="h-8 font-bold text-xs shrink-0 bg-red-600 hover:bg-red-700 text-white self-start sm:self-center"
              >
                <a
                  href={buildWaUrl(DIZI_SUPPORT_PHONE, `Hola Dizi, mi catálogo de la tienda "${store.name}" fue suspendido por inactividad. Quisiera reactivarlo.`)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Contactar a Soporte
                </a>
              </Button>
            </div>
          )}
          {store && store.active && accessState === "pausa" && (
            <div
              data-testid="admin-paused-banner"
              className="bg-amber-500/10 text-amber-950 dark:text-amber-200 border-b border-amber-500/30 text-xs sm:text-sm px-3 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm relative z-30"
            >
              <span className="flex items-start gap-2 leading-tight flex-1">
                <PauseCircle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-amber-900 dark:text-amber-200">
                    Tu catálogo está en pausa. Reactívalo desde S/ {PLANS.emprendedor.price.toFixed(2)}
                  </p>
                  <p className="text-xs text-amber-800 dark:text-amber-300">
                    Tu período de vigencia finalizó. Puedes seguir editando tus productos y tienda, pero tus clientes ven el catálogo en pausa.
                  </p>
                </div>
              </span>
              <Button
                size="sm"
                asChild
                className="h-8 font-bold text-xs shrink-0 bg-amber-600 hover:bg-amber-700 text-white self-start sm:self-center"
              >
                <Link to="/admin/plan">
                  Elegir mi plan
                </Link>
              </Button>
            </div>
          )}
          {store && store.active && accessState === "gracia" && (
            <div
              data-testid="admin-grace-banner"
              className="bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 border-b border-amber-200 dark:border-amber-800 text-xs sm:text-sm px-3 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm relative z-30"
            >
              <span className="flex items-start gap-2 leading-tight flex-1">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-amber-800 dark:text-amber-200">
                    Tu plan venció, renueva para no pausar tu catálogo
                  </p>
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    Estás dentro de los 3 días de tolerancia. Renueva tu plan para mantener tu catálogo activo sin pausas.
                  </p>
                </div>
              </span>
              <Button
                size="sm"
                asChild
                className="h-8 font-bold text-xs shrink-0 bg-amber-600 hover:bg-amber-700 text-white self-start sm:self-center"
              >
                <Link to="/admin/plan">
                  Renovar plan
                </Link>
              </Button>
            </div>
          )}
          {showSemillaNotice && semillaFinFormatted && semillaDaysLeft !== null && (
            <div
              data-testid="admin-semilla-countdown-banner"
              className="bg-indigo-50 text-indigo-950 dark:bg-indigo-950/40 dark:text-indigo-200 border-b border-indigo-200 dark:border-indigo-800 text-xs sm:text-sm px-3 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm relative z-30"
            >
              <span className="flex items-start gap-2 leading-tight flex-1">
                <Clock className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-heading font-bold text-indigo-900 dark:text-indigo-200 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>El plan gratis termina el {semillaFinFormatted}</span>
                    <span
                      data-testid="admin-semilla-countdown-days"
                      className="inline-flex items-center rounded-full bg-indigo-600/15 dark:bg-indigo-400/20 px-2 py-0.5 text-[11px] font-bold text-indigo-900 dark:text-indigo-100"
                    >
                      {formatSemillaCountdown(semillaDaysLeft)}
                    </span>
                  </p>
                  <p className="text-xs text-indigo-800 dark:text-indigo-300">
                    Ese día te regalamos 7 días de Pro; después eliges tu plan desde S/ {PLANS.emprendedor.price.toFixed(2)} para mantener tu catálogo activo.
                  </p>
                </div>
              </span>
              <Button
                size="sm"
                asChild
                className="h-8 font-bold text-xs shrink-0 bg-primary hover:bg-primary/90 text-primary-foreground self-start sm:self-center"
              >
                <Link to="/admin/plan">
                  Ver planes
                </Link>
              </Button>
            </div>
          )}
          <SemillaNoticeDialog
            store={store}
            config={appConfig}
            onDismissed={() => setSemillaDismissedTick((t) => t + 1)}
          />
          <BonoNavidenoDialog
            store={store}
            config={appConfig}
            impersonating={Boolean(impersonating)}
            blockedByHigherPriority={bonoBlockedByHigherPriority}
          />
          <header className="hidden lg:flex h-14 border-b items-center px-3 gap-3 bg-card sticky top-0 z-20">
            <SidebarTrigger />
            <div className="flex-1" />
            {isValidating && (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground mr-2 select-none animate-pulse">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                <span>Actualizando…</span>
              </div>
            )}
          </header>
          {isValidating && (
            <div className="lg:hidden fixed top-3 right-3 z-50 flex items-center gap-1.5 bg-background/90 backdrop-blur border shadow-sm px-2.5 py-1 rounded-full text-[11px] text-muted-foreground animate-pulse select-none">
              <Loader2 className="h-3 w-3 animate-spin text-primary" />
              <span>Actualizando…</span>
            </div>
          )}
          <main className="flex-1 p-4 lg:p-6 bg-background pb-24 lg:pb-6">
            <Outlet />
          </main>

          {/* Bottom Nav para móvil y tablet (< 1024 px) con botón de 3 Puntos (...) */}
          <nav className="lg:hidden fixed bottom-0 left-0 right-0 h-16 bg-card border-t flex items-center justify-around px-1 z-50 shadow-[0_-4px_10px_rgba(0,0,0,0.08)]">
            <MobileNavItem to="/admin/dashboard" icon={Home} label="Inicio" />
            <MobileNavItem to="/admin/productos" icon={Package} label="Productos" />
            <MobileNavItem to="/admin/marketing" icon={Sparkles} label="Promociona" />
            <MobileNavItem to="/admin/link-bio" icon={Link2} label="Link en Bio" />
            
            {/* Botón de 3 Puntos (...) para Ver Más */}
            <button
              type="button"
              onClick={() => setIsMoreOpen(true)}
              className={cn(
                "relative flex flex-col items-center justify-center gap-0.5 flex-1 h-full transition-colors cursor-pointer",
                isMoreActive || isMoreOpen ? "text-primary" : "text-muted-foreground",
              )}
            >
              <div
                className={cn(
                  "flex items-center justify-center h-8 w-12 rounded-full transition-all duration-200",
                  isMoreActive || isMoreOpen ? "bg-primary/10" : "",
                )}
              >
                <MoreHorizontal className="h-5 w-5" />
                {isMoreActive && (
                  <span className="absolute top-2.5 right-3.5 h-2 w-2 rounded-full bg-primary animate-pulse" />
                )}
              </div>
              <span className={cn("text-[10px] font-medium", isMoreActive || isMoreOpen ? "font-bold" : "")}>
                Más
              </span>
            </button>
          </nav>

          {/* Sheet de Opciones Adicionales (Menú 3 Puntos) */}
          <Sheet open={isMoreOpen} onOpenChange={setIsMoreOpen}>
            <SheetContent
              side="bottom"
              hideDefaultClose
              overlayClassName="z-[200]"
              data-testid="more-menu-sheet"
              className="rounded-t-3xl p-0 bg-card border-t max-h-[85vh] overflow-y-auto shadow-2xl z-[200]"
            >
              <SheetHeader className="sticky top-0 z-10 bg-card text-left px-5 pt-5 pb-3 border-b space-y-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <SheetTitle className="text-base font-bold leading-tight">
                      Menú de Opciones
                    </SheetTitle>
                    {store && (
                      <span
                        data-testid="more-menu-store-badge"
                        className="inline-block max-w-full truncate text-xs font-medium text-muted-foreground bg-muted px-2.5 py-0.5 rounded-full border"
                      >
                        {store.name}
                      </span>
                    )}
                  </div>
                  <SheetClose asChild>
                    <button
                      type="button"
                      data-testid="more-menu-close"
                      aria-label="Cerrar menú"
                      className="h-11 w-11 min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-xl border border-border/70 bg-background hover:bg-muted text-foreground flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                    >
                      <X className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </SheetClose>
                </div>
                <SheetDescription className="text-xs text-muted-foreground">
                  Accede a todas las herramientas y secciones adicionales de tu tienda.
                </SheetDescription>
              </SheetHeader>

              <div
                data-testid="more-menu-items"
                data-interactive={isMoreInteractive ? "true" : "false"}
                className={cn(
                  "px-5 py-3 pb-6 grid grid-cols-1 gap-1.5",
                  !isMoreInteractive && "pointer-events-none",
                )}
              >
                <Link
                  to="/admin/metricas"
                  onClick={() => setIsMoreOpen(false)}
                  className="flex items-center justify-between p-3 min-h-[52px] rounded-2xl hover:bg-muted/70 active:bg-muted transition-all border border-transparent hover:border-border"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-indigo-100 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                      <BarChart3 className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-foreground">Métricas</p>
                        {store && getEffectivePlan(store) === "semilla" ? (
                          <Badge className="bg-amber-100 text-amber-800 border-amber-200 text-[9px] font-extrabold py-0.5">
                            Pro
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-xs text-muted-foreground">Visitas, productos vistos y clics a WhatsApp</p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                </Link>

                <Link
                  to="/admin/configuracion"
                  onClick={() => setIsMoreOpen(false)}
                  className="flex items-center justify-between p-3 min-h-[52px] rounded-2xl hover:bg-muted/70 active:bg-muted transition-all border border-transparent hover:border-border"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
                      <Settings className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">Ajustes y Configuración</p>
                      <p className="text-xs text-muted-foreground">Datos del negocio, contacto y moneda</p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                </Link>

                <Link
                  to="/admin/diseno"
                  onClick={() => setIsMoreOpen(false)}
                  className="flex items-center justify-between p-3 min-h-[52px] rounded-2xl hover:bg-muted/70 active:bg-muted transition-all border border-transparent hover:border-border"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-purple-100 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                      <Palette className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">Diseño del Catálogo</p>
                      <p className="text-xs text-muted-foreground">Estilos, temas visuales y plantillas</p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                </Link>

                <Link
                  to="/admin/vendedores"
                  onClick={() => setIsMoreOpen(false)}
                  className="flex items-center justify-between p-3 min-h-[52px] rounded-2xl hover:bg-muted/70 active:bg-muted transition-all border border-transparent hover:border-border"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-teal-100 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                      <Users className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-foreground">Vendedores</p>
                        {store && (getEffectivePlan(store) === "semilla" || getEffectivePlan(store) === "emprendedor") ? (
                          <Badge className="bg-amber-100 text-amber-800 border-amber-200 text-[9px] font-extrabold py-0.5">
                            Disponible en Pro
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-xs text-muted-foreground">WhatsApp múltiple y turnos de atención</p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                </Link>

                <Link
                  to="/admin/plan"
                  onClick={() => setIsMoreOpen(false)}
                  className="flex items-center justify-between p-3 min-h-[52px] rounded-2xl hover:bg-muted/70 active:bg-muted transition-all border border-transparent hover:border-border"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-amber-100 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Star className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">Mi Plan y Suscripción</p>
                      <p className="text-xs text-muted-foreground">Límites, beneficios y facturación</p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                </Link>

                {store?.libroReclamacionesActivo && (
                  <Link
                    to="/admin/reclamaciones"
                    onClick={() => setIsMoreOpen(false)}
                    className="flex items-center justify-between p-3 min-h-[52px] rounded-2xl hover:bg-muted/70 active:bg-muted transition-all border border-transparent hover:border-border"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-blue-100 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                        <ClipboardList className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-foreground">Libro de Reclamaciones</p>
                        <p className="text-xs text-muted-foreground">Reclamos y quejas registradas</p>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                  </Link>
                )}

                {store && (
                  <a
                    href={`/t/${store.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setIsMoreOpen(false)}
                    className="flex items-center justify-between p-3 min-h-[52px] rounded-2xl hover:bg-muted/70 active:bg-muted transition-all border border-transparent hover:border-border"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <ExternalLink className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-foreground">Ver mi Catálogo Público</p>
                        <p className="text-xs text-muted-foreground">Abrir vista como cliente final</p>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                  </a>
                )}

                {store && store.bioLinksEnabled && (
                  <a
                    href={`/bio/${store.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setIsMoreOpen(false)}
                    className="flex items-center justify-between p-3 min-h-[52px] rounded-2xl hover:bg-muted/70 active:bg-muted transition-all border border-transparent hover:border-border"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-cyan-100 dark:bg-cyan-950/50 text-cyan-600 dark:text-cyan-400 flex items-center justify-center shrink-0">
                        <Link2 className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-foreground">Ver mi Link en Bio</p>
                        <p className="text-xs text-muted-foreground">Abrir enlace único para redes sociales</p>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                  </a>
                )}

                <Link
                  to="/admin/ayuda"
                  onClick={() => setIsMoreOpen(false)}
                  className="flex items-center justify-between p-3 min-h-[52px] rounded-2xl hover:bg-muted/70 active:bg-muted transition-all border border-transparent hover:border-border"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-teal-100 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                      <LifeBuoy className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">Centro de Ayuda</p>
                      <p className="text-xs text-muted-foreground">Preguntas frecuentes y soporte</p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                </Link>

                <div className="h-[1px] bg-border my-1" />

                <button
                  type="button"
                  onClick={async () => {
                    setIsMoreOpen(false);
                    await signOut();
                    window.location.href = "/login";
                  }}
                  className="w-full flex items-center justify-between p-3 min-h-[52px] rounded-2xl bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/50 transition-all font-semibold text-sm cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-red-100 dark:bg-red-900/50 flex items-center justify-center shrink-0">
                      <LogOut className="h-5 w-5 text-red-600 dark:text-red-400" />
                    </div>
                    <span>Cerrar Sesión</span>
                  </div>
                </button>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </SidebarProvider>
  );
}

function MobileNavItem({ to, icon: Icon, label }: { to: string; icon: any; label: string }) {
  const path = useRouterState({ select: (r) => r.location.pathname });
  const active = path === to || (to !== "/admin/dashboard" && path.startsWith(to));

  return (
    <Link
      to={to}
      className={cn(
        "relative flex flex-col items-center justify-center gap-0.5 flex-1 h-full transition-colors",
        active ? "text-primary" : "text-muted-foreground",
      )}
    >
      <div
        className={cn(
          "flex items-center justify-center h-8 w-12 rounded-full transition-all duration-200",
          active ? "bg-primary/10" : "",
        )}
      >
        <Icon className="h-5 w-5" />
      </div>
      <span className={cn("text-[10px] font-medium", active ? "font-bold" : "")}>{label}</span>
    </Link>
  );
}

