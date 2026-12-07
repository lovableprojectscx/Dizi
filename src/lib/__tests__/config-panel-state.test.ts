import { describe, expect, it } from "vitest";
import type { Store } from "@/lib/types";
import {
  extractConfigFormSnapshot,
  formatStoreLinkPrefix,
  getConfigBlockingIssue,
  isConfigStateDirty,
} from "@/lib/config-panel-state";

function makeStore(overrides: Partial<Store> = {}): Store {
  return {
    id: "store-1",
    slug: "mi-tienda",
    name: "Mi Tienda",
    phone: "51999888777",
    countryCode: "51",
    countryIso: "PE",
    logo: null,
    plan: "semilla",
    active: true,
    createdAt: "2026-09-01T00:00:00.000Z",
    whatsappClicks: 0,
    priceFilterEnabled: false,
    libroReclamacionesActivo: false,
    empresaRuc: "",
    empresaRazonSocial: "",
    empresaDireccion: "",
    showDiziBranding: true,
    orderLinkEnabled: false,
    categories: [],
    products: [],
    ...overrides,
  };
}

describe("config-panel-state (F67 Parte 1)", () => {
  it("detecta estado limpio y dirty real al editar campos de Configuración", () => {
    const store = makeStore();
    const baseline = extractConfigFormSnapshot(store);

    expect(isConfigStateDirty(baseline, baseline)).toBe(false);
    expect(isConfigStateDirty({ ...baseline, name: "  Mi Tienda  " }, baseline)).toBe(false);
    expect(isConfigStateDirty({ ...baseline, name: "Mi Tienda Nueva" }, baseline)).toBe(true);
    expect(isConfigStateDirty({ ...baseline, priceFilterEnabled: true }, baseline)).toBe(true);
    expect(isConfigStateDirty({ ...baseline, logo: "data:image/webp;base64,abc" }, baseline)).toBe(
      true,
    );
  });

  it("prioriza y explica el motivo que bloquea el guardado junto al campo destino", () => {
    const baseValid = {
      name: "Mi Tienda",
      phone: "51999888777",
      isPhoneValid: true,
      slug: "mi-tienda",
      slugStatus: "idle" as const,
      libroActivo: false,
      empresaRuc: "",
      empresaRazonSocial: "",
      empresaDireccion: "",
    };

    expect(getConfigBlockingIssue(baseValid)).toBeNull();

    expect(getConfigBlockingIssue({ ...baseValid, slug: "ab", slugStatus: "invalid" })).toEqual({
      fieldId: "config-slug-field",
      message: "El enlace de tu tienda debe tener al menos 3 caracteres",
    });

    expect(getConfigBlockingIssue({ ...baseValid, slugStatus: "taken" })).toEqual({
      fieldId: "config-slug-field",
      message: "Ese enlace ya está en uso, elige otro",
    });

    expect(getConfigBlockingIssue({ ...baseValid, slugStatus: "error" })).toEqual({
      fieldId: "config-slug-field",
      message: "No pudimos comprobar el enlace. Vuelve a intentarlo",
    });

    expect(getConfigBlockingIssue({ ...baseValid, name: "   " })).toEqual({
      fieldId: "config-name-field",
      message: "Escribe el nombre de tu tienda para guardar",
    });

    expect(getConfigBlockingIssue({ ...baseValid, isPhoneValid: false })).toEqual({
      fieldId: "config-phone-field",
      message: "Corrige el número de WhatsApp para guardar",
    });

    expect(getConfigBlockingIssue({ ...baseValid, libroActivo: true })).toEqual({
      fieldId: "config-ruc-field",
      message: "Completa el RUC (11 dígitos) para activar el Libro de Reclamaciones",
    });

    expect(
      getConfigBlockingIssue({
        ...baseValid,
        libroActivo: true,
        empresaRuc: "20123456789",
      }),
    ).toEqual({
      fieldId: "config-razon-field",
      message: "Completa la Razón Social para activar el Libro de Reclamaciones",
    });

    expect(
      getConfigBlockingIssue({
        ...baseValid,
        libroActivo: true,
        empresaRuc: "20123456789",
        empresaRazonSocial: "Mi Empresa S.A.C.",
      }),
    ).toEqual({
      fieldId: "config-direccion-field",
      message: "Completa la Dirección Fiscal para activar el Libro de Reclamaciones",
    });
  });

  it("formatea el prefijo de dominio real quitando esquema y barras finales", () => {
    expect(formatStoreLinkPrefix("https://dizi.idenza.site")).toBe("dizi.idenza.site/t/");
    expect(formatStoreLinkPrefix("https://dizicatalogo.com/")).toBe("dizicatalogo.com/t/");
    expect(formatStoreLinkPrefix("http://localhost:5173")).toBe("localhost:5173/t/");
  });
});
