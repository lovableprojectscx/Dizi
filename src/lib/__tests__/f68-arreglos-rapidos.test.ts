import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { resolveFilteredSwapIndices } from "../product-order";
import { validateLibroReclamacionesConfig } from "../libro-reclamaciones";
import { formatPhoneDisplay } from "../phone";
import { getEffectiveProductLimit, type Store } from "../types";

describe("F68 · Arreglos rápidos", () => {
  it("F68-1: resolveFilteredSwapIndices traduce índices filtrados a posiciones reales sin tocar otras categorías", () => {
    const allProducts = [
      { id: "v1", categoryId: "vestidos" },
      { id: "z1", categoryId: "zapatos" },
      { id: "v2", categoryId: "vestidos" },
      { id: "z2", categoryId: "zapatos" },
      { id: "v3", categoryId: "vestidos" },
    ];
    const onlyVestidos = allProducts.filter((p) => p.categoryId === "vestidos"); // [v1, v2, v3]

    // Bajar v1 (idx 0 -> 1 en filtrados) debe intercambiar índices reales 0 y 2 (v1 y v2), nunca z1 (índice 1)
    const swapDown = resolveFilteredSwapIndices(allProducts, onlyVestidos, 0, 1);
    expect(swapDown).toEqual([0, 2]);

    // Subir v3 (idx 2 -> 1 en filtrados) debe intercambiar índices reales 4 y 2 (v3 y v2)
    const swapUp = resolveFilteredSwapIndices(allProducts, onlyVestidos, 2, 1);
    expect(swapUp).toEqual([4, 2]);

    // Fuera de rango devuelve null
    expect(resolveFilteredSwapIndices(allProducts, onlyVestidos, 0, -1)).toBeNull();
    expect(resolveFilteredSwapIndices(allProducts, onlyVestidos, 2, 3)).toBeNull();
  });

  it("F68-3: validateLibroReclamacionesConfig bloquea activación con RUC, Razón Social o Dirección vacíos", () => {
    // Desactivado siempre es válido
    expect(
      validateLibroReclamacionesConfig({ activo: false, ruc: "", razonSocial: "", direccion: "" }),
    ).toEqual({ ok: true, errors: {} });

    // Activo con todo vacío falla en los 3 campos
    const emptyRes = validateLibroReclamacionesConfig({
      activo: true,
      ruc: "",
      razonSocial: "   ",
      direccion: "",
    });
    expect(emptyRes.ok).toBe(false);
    expect(emptyRes.errors.ruc).toBeTruthy();
    expect(emptyRes.errors.razonSocial).toBeTruthy();
    expect(emptyRes.errors.direccion).toBeTruthy();

    // RUC incompleto (< 11 dígitos) falla
    const shortRuc = validateLibroReclamacionesConfig({
      activo: true,
      ruc: "2012345",
      razonSocial: "Mi Tienda S.A.C.",
      direccion: "Av. Larco 123, Lima",
    });
    expect(shortRuc.ok).toBe(false);
    expect(shortRuc.errors.ruc).toContain("11");
    expect(shortRuc.errors.razonSocial).toBeUndefined();
    expect(shortRuc.errors.direccion).toBeUndefined();

    // Activo con los 3 datos completos pasa
    const validRes = validateLibroReclamacionesConfig({
      activo: true,
      ruc: "20123456789",
      razonSocial: "Mi Tienda S.A.C.",
      direccion: "Av. Larco 123, Lima",
    });
    expect(validRes).toEqual({ ok: true, errors: {} });
  });

  it("F68-4: formatPhoneDisplay formatea sin doble prefijo +51 para Perú con/sin 51 y extranjeros", () => {
    // Perú con 51
    const peWith51 = formatPhoneDisplay("51999888777", "PE");
    expect(peWith51).toBe("+51 999 888 777");
    expect(peWith51).not.toContain("+51 +51");

    // Perú sin 51
    const peWithout51 = formatPhoneDisplay("999888777", "PE");
    expect(peWithout51).toBe("+51 999 888 777");

    // Extranjero (Colombia y México)
    expect(formatPhoneDisplay("573012345678", "CO")).toBe("+57 301 2345678");
    expect(formatPhoneDisplay("3012345678", "CO")).toBe("+57 301 2345678");
    expect(formatPhoneDisplay("525512345678", "MX")).toBe("+52 55 1234 5678");
  });

  it("F68-7: vercel.json no incluye upgrade-insecure-requests en Content-Security-Policy-Report-Only", () => {
    const vercelPath = path.resolve(process.cwd(), "vercel.json");
    const vercelConfig = JSON.parse(fs.readFileSync(vercelPath, "utf8"));
    const headersList = vercelConfig.headers.flatMap((h: { headers: Array<{ key: string; value: string }> }) => h.headers);
    const cspReportOnly = headersList.find(
      (h: { key: string; value: string }) => h.key === "Content-Security-Policy-Report-Only",
    );
    expect(cspReportOnly).toBeDefined();
    expect(cspReportOnly.value).not.toContain("upgrade-insecure-requests");
  });

  it("F68-8: getEffectiveProductLimit refleja límite real cuando el plan venció tras la gracia", () => {
    const expiredProStore = {
      id: "st-1",
      slug: "zz-audit-f68-exp",
      name: "Test",
      plan: "pro",
      planExpiresAt: "2026-01-01T00:00:00.000Z",
    } as Store;
    expect(getEffectiveProductLimit(expiredProStore)).toBe(20);
  });
});
