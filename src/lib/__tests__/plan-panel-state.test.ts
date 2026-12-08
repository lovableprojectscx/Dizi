import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppConfigState } from "@/lib/access-state";
import type { Product, Store } from "@/lib/types";
import {
  INCLUDED_SETUP_HELP_TEXT,
  PAYMENT_INFO_TEXT,
  buildPlanActivationWhatsAppMessage,
  buildPublicStoreUrl,
  buildReferralWhatsAppMessage,
  countVisibleProducts,
  formatExpiringSoonHeadline,
  formatPlanExpiredDateSentence,
  formatPlanExpiresOnSentence,
  formatRemainingDaysLabel,
  getStoreProductUsage,
} from "@/lib/plan-panel-state";

function makeProduct(id: string, visible: boolean): Product {
  return {
    id,
    name: `Producto ${id}`,
    description: "",
    price: 50,
    categoryId: "cat-1",
    image: "/images/sin-foto.svg",
    visible,
    createdAt: "2026-11-01T00:00:00.000Z",
  };
}

function makeStore(overrides: Partial<Store> = {}): Store {
  return {
    id: "store-test-1",
    ownerId: "user-test-1",
    name: "Tienda Prueba",
    slug: "tienda-prueba-plan",
    phone: "51999888777",
    countryCode: "51",
    niche: "moda",
    plan: "pro",
    planExpiresAt: "2026-12-20T15:00:00.000Z",
    subscriptionStatus: "active",
    model: "grid",
    brandColor: "#312E81",
    bgColor: "#ffffff",
    textColor: "#111827",
    cardBg: "#f8fafc",
    accentColor: "#eef2ff",
    borderRadius: "12px",
    imgShape: "rounded",
    isDark: false,
    categories: [],
    products: [
      makeProduct("p1", true),
      makeProduct("p2", true),
      makeProduct("p3-oculto", false),
    ],
    active: true,
    createdAt: "2026-09-15T15:00:00.000Z",
    whatsappClicks: 0,
    views: 0,
    ...overrides,
  };
}

const FIXED_NOW = new Date("2026-12-10T15:00:00.000Z");

describe("F67 · plan-panel-state: conteo y límite compartido Inicio / Mi Plan", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(FIXED_NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("cuenta solo productos visibles (ignora ocultos)", () => {
    const store = makeStore();
    expect(countVisibleProducts(store.products)).toBe(2);
  });

  it("caso 1 (activo): Inicio y Mi Plan muestran 2 visibles y límite 300", () => {
    const store = makeStore({
      plan: "pro",
      planExpiresAt: "2026-12-20T15:00:00.000Z",
      subscriptionStatus: "active",
    });
    const config: AppConfigState = { pausaActiva: true, pausaDesde: "2026-11-01T00:00:00.000Z" };

    const usage = getStoreProductUsage(store, config, FIXED_NOW);
    expect(usage.used).toBe(2);
    expect(usage.limit).toBe(300);
    expect(usage.accessState).toBe("activa");
    expect(usage.showNoActivePlan).toBe(false);
    expect(usage.dashboardValue).toBe("2/300");
    expect(usage.planUsageLabel).toBe("2 / 300");
  });

  it("caso 2 (vence hoy): Inicio y Mi Plan conservan límite 300", () => {
    const store = makeStore({
      plan: "pro",
      planExpiresAt: "2026-12-10T23:59:59.000Z",
      subscriptionStatus: "trial",
    });
    const config: AppConfigState = { pausaActiva: true, pausaDesde: "2026-11-01T00:00:00.000Z" };

    const usage = getStoreProductUsage(store, config, FIXED_NOW);
    expect(usage.used).toBe(2);
    expect(usage.limit).toBe(300);
    expect(usage.accessState).toBe("activa");
    expect(usage.dashboardValue).toBe("2/300");
    expect(usage.planUsageLabel).toBe("2 / 300");
  });

  it("caso 3 (vencido en gracia, <= 3 días): Inicio y Mi Plan conservan límite 300", () => {
    const store = makeStore({
      plan: "pro",
      planExpiresAt: "2026-12-08T15:00:00.000Z", // venció hace 2 días
      subscriptionStatus: "active",
    });
    const config: AppConfigState = { pausaActiva: true, pausaDesde: "2026-11-01T00:00:00.000Z" };

    const usage = getStoreProductUsage(store, config, FIXED_NOW);
    expect(usage.accessState).toBe("gracia");
    expect(usage.used).toBe(2);
    expect(usage.limit).toBe(300);
    expect(usage.showNoActivePlan).toBe(false);
    expect(usage.dashboardValue).toBe("2/300");
    expect(usage.planUsageLabel).toBe("2 / 300");
  });

  it("caso 4 (vencido sin pausa, > 3 días y pausaActiva=false): Inicio y Mi Plan coinciden en límite efectivo 20", () => {
    const store = makeStore({
      plan: "pro",
      planExpiresAt: "2026-12-01T15:00:00.000Z", // venció hace 9 días
      subscriptionStatus: "active",
    });
    const config: AppConfigState = { pausaActiva: false, pausaDesde: null };

    const usage = getStoreProductUsage(store, config, FIXED_NOW);
    expect(usage.accessState).toBe("activa");
    expect(usage.used).toBe(2);
    expect(usage.limit).toBe(20);
    expect(usage.showNoActivePlan).toBe(false);
    expect(usage.dashboardValue).toBe("2/20");
    expect(usage.planUsageLabel).toBe("2 / 20");
  });

  it("caso 5 (en pausa, > 3 días y pausaActiva=true): límite 0, Inicio muestra '2' y Mi Plan '2 / 0 (en pausa)'", () => {
    const store = makeStore({
      plan: "pro",
      planExpiresAt: "2026-12-01T15:00:00.000Z", // venció hace 9 días
      subscriptionStatus: "active",
    });
    const config: AppConfigState = { pausaActiva: true, pausaDesde: "2026-11-01T00:00:00.000Z" };

    const usage = getStoreProductUsage(store, config, FIXED_NOW);
    expect(usage.accessState).toBe("pausa");
    expect(usage.used).toBe(2);
    expect(usage.limit).toBe(0);
    expect(usage.showNoActivePlan).toBe(true);
    expect(usage.progressPercent).toBe(100);
    expect(usage.dashboardValue).toBe("2");
    expect(usage.planUsageLabel).toBe("2 / 0 (en pausa)");
  });

  it("suscripción cancelada también se trata sin plan activo en Inicio y Mi Plan", () => {
    const store = makeStore({
      plan: "pro",
      subscriptionStatus: "cancelled",
      planExpiresAt: undefined,
    });
    const config: AppConfigState = { pausaActiva: false, pausaDesde: null };

    const usage = getStoreProductUsage(store, config, FIXED_NOW);
    expect(usage.showNoActivePlan).toBe(true);
    expect(usage.limit).toBe(0);
    expect(usage.dashboardValue).toBe("2");
    expect(usage.planUsageLabel).toBe("2 / 0 (en pausa)");
  });
});

describe("F67 · plan-panel-state: textos singulares, fechas vacías y mensajes WhatsApp", () => {
  it("singulariza días restantes y vencimiento correctamente", () => {
    expect(formatRemainingDaysLabel(1)).toBe("1 día restante");
    expect(formatRemainingDaysLabel(2)).toBe("2 días restantes");
    expect(formatRemainingDaysLabel(0)).toBe("");
    expect(formatRemainingDaysLabel(null)).toBe("");

    expect(formatExpiringSoonHeadline(0, true)).toBe("Tu suscripción vence hoy");
    expect(formatExpiringSoonHeadline(1, true)).toBe("Tu suscripción vence hoy");
    expect(formatExpiringSoonHeadline(1, false)).toBe("Tu suscripción vence en 1 día");
    expect(formatExpiringSoonHeadline(4, false)).toBe("Tu suscripción vence en 4 días");
  });

  it("nunca produce 'venció el .' ni 'Vence el .' cuando falta la fecha", () => {
    expect(formatPlanExpiredDateSentence(null)).toBe("Tu plan venció.");
    expect(formatPlanExpiredDateSentence("")).toBe("Tu plan venció.");
    expect(formatPlanExpiredDateSentence(undefined)).toBe("Tu plan venció.");
    expect(formatPlanExpiredDateSentence("2026-12-01T15:00:00.000Z")).toMatch(
      /^Tu plan venció el .+\.$/,
    );

    expect(formatPlanExpiresOnSentence(null)).toBe("");
    expect(formatPlanExpiresOnSentence("")).toBe("");
    expect(formatPlanExpiresOnSentence("2026-12-20T15:00:00.000Z")).toMatch(/^Vence el .+\.$/);
  });

  it("mensaje de WhatsApp de activación incluye plan, Mensual/Anual y enlace de tienda sin datos personales", () => {
    const storeUrl = buildPublicStoreUrl("mi-tienda", "https://dizi.idenza.site/");
    expect(storeUrl).toBe("https://dizi.idenza.site/t/mi-tienda");

    const msgMensual = buildPlanActivationWhatsAppMessage({
      planName: "Catálogo Pro",
      isAnnual: false,
      storeName: "Tienda Prueba",
      storeUrl,
    });
    expect(msgMensual).toContain("Catálogo Pro");
    expect(msgMensual).toContain("Mensual");
    expect(msgMensual).toContain("https://dizi.idenza.site/t/mi-tienda");
    expect(msgMensual).not.toContain("51999888777");

    const msgAnual = buildPlanActivationWhatsAppMessage({
      planName: "Emprendedor",
      isAnnual: true,
      storeName: "Tienda Prueba",
      storeUrl,
      isLowerPlan: true,
    });
    expect(msgAnual).toContain("cambiar al plan Emprendedor (Anual)");
    expect(msgAnual).toContain("https://dizi.idenza.site/t/mi-tienda");
  });

  it("mensaje de referidos no dice 'Regístrate gratis' y refleja la prueba de 7 días de Pro", () => {
    const msg = buildReferralWhatsAppMessage("https://dizi.idenza.site/register?ref=mi-tienda");
    expect(msg).not.toMatch(/regístrate gratis/i);
    expect(msg).toContain("Prueba 7 días gratis del plan Pro");
    expect(msg).toContain("https://dizi.idenza.site/register?ref=mi-tienda");
  });

  it("textos comerciales de pago y ayuda cumplen decisiones de Jack sin número ni titular", () => {
    expect(PAYMENT_INFO_TEXT).toContain("Yape o transferencia");
    expect(PAYMENT_INFO_TEXT).toContain("Te ayudamos a configurar tu tienda");
    expect(PAYMENT_INFO_TEXT).not.toMatch(/9\d{8}/);
    expect(INCLUDED_SETUP_HELP_TEXT).toBe("Te ayudamos a configurar tu tienda");
  });
});
