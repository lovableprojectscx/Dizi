/**
 * @file super.tsx
 * @description Layout principal y guard de seguridad para el Panel Super Administrador de Dizi.
 * Implementa control de acceso basado en roles (RBAC) verificando que el usuario autenticado
 * posea el rol 'super_admin'. Provee la barra lateral de navegación con enlaces a Dashboard,
 * Tiendas, Promociones y Referidos, junto con soporte de colapso y cierre de sesión.
 */

import {
  createFileRoute,
  Outlet,
  Link,
  redirect,
  useRouterState,
  useNavigate,
} from "@tanstack/react-router";
import { useEffect } from "react";
import { useApp } from "@/lib/store";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import {
  LayoutDashboard,
  Store as StoreIcon,
  ShieldCheck,
  LogOut,
  BadgePercent,
  Users,
  ClipboardList,
} from "lucide-react";
import { signOut } from "@/lib/auth";

/**
 * Ruta raíz `/super`.
 * Su `beforeLoad` intercepta la navegación para asegurar que solo usuarios con rol 'super_admin'
 * puedan acceder a cualquier subruta de administración de plataforma. Excluye `/super/login`.
 */
export const Route = createFileRoute("/super")({
  beforeLoad: async ({ location }) => {
    // Permitir acceso a la página de login sin estar autenticado
    if (location.pathname === "/super/login") return;

    const { getActiveSession, getSessionSync, getUserRole } = await import("@/lib/auth");
    try {
      const session = await getActiveSession();
      const role = getUserRole(session?.user ?? null);
      if (!session || role !== "super_admin") {
        throw redirect({ to: "/super/login" });
      }
    } catch (err) {
      // Si el error es una redirección intencional de TanStack Router, lo relanzamos
      if (err && typeof err === "object" && "to" in err) {
        throw err;
      }
      console.warn(
        "[super beforeLoad] Falló la verificación de sesión en red, usando almacenamiento local:",
        err,
      );
      const session = getSessionSync();
      const role = getUserRole(session?.user ?? null);
      if (!session || role !== "super_admin") {
        throw redirect({ to: "/super/login" });
      }
    }
  },
  component: SuperLayout,
});

const items = [
  { title: "Dashboard", url: "/super/dashboard", icon: LayoutDashboard },
  { title: "Tiendas", url: "/super/tiendas", icon: StoreIcon },
  { title: "Promociones", url: "/super/promociones", icon: BadgePercent },
  { title: "Referidos", url: "/super/referidos", icon: Users },
  { title: "Encuestas", url: "/super/encuestas", icon: ClipboardList },
];

/**
 * Componente contenedor de diseño para el Panel Super Administrador.
 * En caso de renderizar `/super/login`, muestra únicamente el contenido en pantalla completa sin sidebar.
 * Para el resto de rutas, monta el `SidebarProvider` con las opciones de control global de tiendas,
 * métricas y cupones promocionales.
 */
function SuperLayout() {
  const path = useRouterState({ select: (r) => r.location.pathname });
  const navigate = useNavigate();
  const fetchData = useApp((s) => s.fetchData);

  useEffect(() => {
    if (path === "/super/login") return;

    // Al montar en rutas super admin, fetchData(true) forzado
    fetchData(true);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        const last = useApp.getState().lastFetched;
        if (!last || Date.now() - last > 5 * 60 * 1000) {
          fetchData(true);
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [path === "/super/login", fetchData]);

  const handleLogout = async () => {
    await signOut();
    navigate({ to: "/super/login" });
  };

  if (path === "/super/login") {
    return (
      <main className="min-h-screen">
        <Outlet />
      </main>
    );
  }

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full">
        <Sidebar collapsible="icon">
          <SidebarHeader>
            <Link to="/super/dashboard" className="flex items-center gap-2 px-2 py-2">
              <div className="h-8 w-8 rounded-lg bg-foreground text-background flex items-center justify-center shrink-0">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <span className="font-semibold">Dizi Admin</span>
            </Link>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>Control</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {items.map((it) => (
                    <SidebarMenuItem key={it.url}>
                      <SidebarMenuButton asChild isActive={path === it.url}>
                        <Link to={it.url}>
                          <it.icon className="h-4 w-4" />
                          <span>{it.title}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                  {/* Logout */}
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      onClick={handleLogout}
                      className="text-destructive hover:text-destructive"
                    >
                      <LogOut className="h-4 w-4" />
                      <span>Cerrar Sesion</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
        </Sidebar>
        <div className="flex-1 flex flex-col min-w-0">
          <header className="h-14 border-b flex items-center justify-between px-3 gap-3 bg-card sticky top-0 z-20">
            <div className="flex items-center gap-3">
              <SidebarTrigger />
              <span className="text-sm text-muted-foreground">Panel Dizi — Super Admin</span>
            </div>
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-destructive transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </header>
          <main className="flex-1 p-4 md:p-6 bg-background">
            <Outlet />
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}

