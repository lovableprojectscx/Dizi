/**
 * @file auth-sync.ts
 * @description Lectura síncrona de sesión/rol desde `localStorage` sin importar `@supabase/supabase-js`.
 * Permite que `meta-pixel.ts` y rutas públicas consulten el rol local sin arrastrar `vendor-supabase`.
 */

import type { User, Session } from "@supabase/supabase-js";

export type AuthRole = "super_admin" | "store_owner" | null;

export function getUserRole(user: User | null): AuthRole {
  if (!user) return null;
  const appMeta = user.app_metadata as { role?: string } | undefined;
  if (appMeta?.role === "super_admin") return "super_admin";
  return "store_owner";
}

export function getSessionSync(): Session | null {
  try {
    const raw = Object.keys(localStorage).find((k) => k.includes("auth-token"));
    if (!raw) return null;
    const parsed = JSON.parse(localStorage.getItem(raw) ?? "null");
    return parsed?.currentSession ?? null;
  } catch {
    return null;
  }
}

export function getRoleSync(): AuthRole {
  const session = getSessionSync();
  return getUserRole(session?.user ?? null);
}
