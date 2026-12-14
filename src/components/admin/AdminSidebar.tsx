/**
 * @file AdminSidebar.tsx
 * @description Barra de navegación lateral colapsable para el panel de administración (/admin/*).
 * Organiza las rutas en tres grupos lógicos: "Mi tienda" (Inicio, Productos),
 * "Canales y Apariencia" (Link en Bio, Diseño) y "Configuración" (Ajustes, Reclamaciones, Plan, Ayuda).
 * Incluye acceso rápido para ver la tienda en vivo y botón de cierre de sesión.
 */

import { Link, useRouterState } from "@tanstack/react-router";
import { signOut } from "@/lib/auth";
import { useApp } from "@/lib/store";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
} from "@/components/ui/sidebar";
import {
  Home,
  Package,
  Settings,
  Star,
  Palette,
  LogOut,
  ClipboardList,
  Link2,
  Sparkles,
  LifeBuoy,
  Users,
  BarChart3,
} from "lucide-react";
import { getEffectivePlan } from "@/lib/types";

interface NavItem {
  title: string;
  url: string;
  icon: any;
  badge?: string;
}

/**
 * Componente de barra lateral interactiva del panel de administración.
 */
export function AdminSidebar() {
  const path = useRouterState({ select: (r) => r.location.pathname });
  const storeId = useApp((s) => s.currentStoreId);
  const store = useApp((s) => s.stores.find((st) => st.id === storeId));

  const effectivePlan = store ? getEffectivePlan(store) : "semilla";
  const isPro = effectivePlan === "pro" || effectivePlan === "ilimitado";

  const section1: NavItem[] = [
    { title: "Inicio", url: "/admin/dashboard", icon: Home },
    { title: "Productos", url: "/admin/productos", icon: Package },
    {
      title: "Métricas",
      url: "/admin/metricas",
      icon: BarChart3,
      badge: effectivePlan === "semilla" ? "Pro" : undefined,
    },
  ];

  const section2: NavItem[] = [
    { title: "Promociona", url: "/admin/marketing", icon: Sparkles },
    { title: "Link en Bio", url: "/admin/link-bio", icon: Link2 },
    { title: "Diseño", url: "/admin/diseno", icon: Palette },
  ];

  const section3: NavItem[] = [
    { title: "Configuración", url: "/admin/configuracion", icon: Settings },
    {
      title: "Vendedores",
      url: "/admin/vendedores",
      icon: Users,
      badge: !isPro ? "Pro" : undefined,
    },
    ...(store?.libroReclamacionesActivo
      ? [{ title: "Reclamaciones", url: "/admin/reclamaciones", icon: ClipboardList }]
      : []),
    { title: "Mi Plan", url: "/admin/plan", icon: Star },
    { title: "Ayuda", url: "/admin/ayuda", icon: LifeBuoy },
  ];

  return (
    <Sidebar collapsible="icon" desktopBreakpoint="lg">
      <SidebarHeader className="border-b border-border/60 pb-3">
        <Link to="/admin/dashboard" className="flex items-center gap-2 px-3 py-2 hover:opacity-90 transition-opacity">
          <img src="/images/logo-dizi.webp" alt="Dizi" width="74" height="32" className="h-8 w-auto object-contain group-data-[collapsible=icon]:hidden" />
          <img src="/images/icono-96.webp" alt="Dizi" width="32" height="32" className="h-8 w-8 object-contain hidden group-data-[collapsible=icon]:block" />
        </Link>
      </SidebarHeader>

      <SidebarContent>
        {/* Grupo 1: Mi Tienda */}
        <SidebarGroup>
          <SidebarGroupLabel className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/75">
            Mi tienda
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {section1.map((it) => {
                const active = path === it.url;
                return (
                  <SidebarMenuItem key={it.url}>
                    <SidebarMenuButton asChild isActive={active} tooltip={it.title}>
                      <Link to={it.url} className="flex items-center justify-between gap-2 w-full min-w-0">
                        <div className="flex items-center gap-2 min-w-0 group-data-[collapsible=icon]:justify-center">
                          <it.icon className="h-4 w-4 shrink-0" />
                          <span className="truncate group-data-[collapsible=icon]:hidden">{it.title}</span>
                        </div>
                        {it.badge && (
                          <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 rounded border border-amber-200/60 shrink-0 group-data-[collapsible=icon]:hidden">
                            {it.badge}
                          </span>
                        )}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Grupo 2: Canales y Apariencia */}
        <SidebarGroup>
          <SidebarGroupLabel className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/75">
            Canales y Apariencia
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {section2.map((it) => {
                const active = path === it.url;
                return (
                  <SidebarMenuItem key={it.url}>
                    <SidebarMenuButton asChild isActive={active} tooltip={it.title}>
                      <Link to={it.url} className="flex items-center justify-between gap-2 w-full min-w-0">
                        <div className="flex items-center gap-2 min-w-0 group-data-[collapsible=icon]:justify-center">
                          <it.icon className="h-4 w-4 shrink-0" />
                          <span className="truncate group-data-[collapsible=icon]:hidden">{it.title}</span>
                        </div>
                        {it.badge && (
                          <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 rounded border border-amber-200/60 shrink-0 group-data-[collapsible=icon]:hidden">
                            {it.badge}
                          </span>
                        )}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Grupo 3: Ajustes y Cuenta */}
        <SidebarGroup>
          <SidebarGroupLabel className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/75">
            Ajustes y Cuenta
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {section3.map((it) => {
                const active = path === it.url;
                return (
                  <SidebarMenuItem key={it.url}>
                    <SidebarMenuButton asChild isActive={active} tooltip={it.title}>
                      <Link to={it.url} className="flex items-center justify-between gap-2 w-full min-w-0">
                        <div className="flex items-center gap-2 min-w-0 group-data-[collapsible=icon]:justify-center">
                          <it.icon className="h-4 w-4 shrink-0" />
                          <span className="truncate group-data-[collapsible=icon]:hidden">{it.title}</span>
                        </div>
                        {it.badge && (
                          <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 rounded border border-amber-200/60 shrink-0 group-data-[collapsible=icon]:hidden">
                            {it.badge}
                          </span>
                        )}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}

              {/* Cerrar Sesión */}
              <SidebarMenuItem>
                <SidebarMenuButton
                  tooltip="Cerrar Sesión"
                  onClick={async () => {
                    await signOut();
                    window.location.href = "/login";
                  }}
                  className="text-destructive hover:text-destructive hover:bg-destructive/10"
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                  <span className="truncate group-data-[collapsible=icon]:hidden">Cerrar Sesión</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
