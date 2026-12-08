import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildWaUrl, normalizeStorePhone } from "@/lib/whatsapp";
import { hasPaidActivePlan, type AppConfigState } from "@/lib/access-state";
import { isEligibleForTrialRewards, F55_TRIAL_REWARDS_CUTOFF } from "@/lib/trial-rewards";
import {
  formatHeroPlanBadge,
  formatProductsPlanLabel,
  getNextStep,
} from "@/lib/panel-home";
import type { Store } from "@/lib/types";

const CONFIG_PAUSA_ON: AppConfigState = {
  pausaActiva: true,
  pausaDesde: "2026-12-25T03:00:00.000Z",
  semillaFin: "2026-12-25",
};

function makeBaseStore(overrides: Partial<Store> = {}): Store {
  return {
    id: "s_zz_audit_f573",
    name: "Tienda Prueba F57.3",
    slug: "tienda-prueba-f573",
    phone: "51987654321",
    countryCode: "51",
    countryIso: "PE",
    brandColor: "#4338CA",
    bgColor: "#FFFFFF",
    textColor: "#0F172A",
    active: true,
    isPublished: true,
    plan: "pro",
    subscriptionStatus: "trial",
    planExpiresAt: "2027-01-01T11:00:00.000Z",
    createdAt: "2026-09-15T15:00:00.000Z",
    model: "minimalista",
    products: [
      {
        id: "p1",
        name: "Polera",
        price: 79.9,
        visible: true,
        isSample: false,
        image: "/images/sin-foto.svg",
      } as any,
    ],
    categories: [],
    ...overrides,
  } as Store;
}

describe("F57.3 · Arreglos del ensayo del 25 dic (Escenarios E1–E8)", () => {
  it("E1 página en pausa: teléfono con 51 y sin 51 generan ambos wa.me/51987654321 sin duplicar prefijo", () => {
    const withPrefix = normalizeStorePhone("51987654321", "51");
    const withoutPrefix = normalizeStorePhone("987654321", "51");
    const formatted = normalizeStorePhone("+51 987 654 321", "51");

    expect(withPrefix).toBe("51987654321");
    expect(withoutPrefix).toBe("51987654321");
    expect(formatted).toBe("51987654321");

    expect(buildWaUrl(withPrefix, "Hola")).toBe("https://wa.me/51987654321?text=Hola");
    expect(buildWaUrl(withoutPrefix, "Hola")).toBe("https://wa.me/51987654321?text=Hola");
    expect(buildWaUrl(withPrefix, "Hola")).not.toContain("5151");
  });

  it("E2 Mi Plan en gracia: admin.plan.tsx no tiene '$ ' literal en JSX (solo S/ {PLANS...})", () => {
    const planSrc = fs.readFileSync(
      path.resolve(__dirname, "../../routes/admin.plan.tsx"),
      "utf-8",
    );
    // Verifica que las franjas JSX (gracia y vencido) usen {PLANS...} y nunca ${PLANS...} fuera de template literal
    expect(planSrc).not.toContain("sin pausas desde S/ ${PLANS");
    expect(planSrc).not.toContain("todos tus productos desde S/ ${PLANS");
    expect(planSrc).toContain("sin pausas desde S/ {PLANS.emprendedor.price.toFixed(2)}");
    expect(planSrc).toContain("todos tus productos desde S/ {PLANS.emprendedor.price.toFixed(2)}");
  });

  it("E3 último día de prueba: admin.plan.tsx usa 'Tu suscripción vence hoy' y nunca 'vence en hoy'", () => {
    const planSrc = fs.readFileSync(
      path.resolve(__dirname, "../../routes/admin.plan.tsx"),
      "utf-8",
    );
    const planStateSrc = fs.readFileSync(
      path.resolve(__dirname, "../plan-panel-state.ts"),
      "utf-8",
    );
    expect(planSrc + "\n" + planStateSrc).toContain('"Tu suscripción vence hoy"');
    expect(planSrc).not.toContain('vence en {days === 0 ? "hoy"');
  });

  it("E4 tienda en prueba Pro: hasPaidActivePlan es false para que ninguna tarjeta sea Plan Actual", () => {
    const trialStore = makeBaseStore({
      plan: "pro",
      subscriptionStatus: "trial",
      planExpiresAt: "2027-01-01T11:00:00.000Z",
    });
    const now = new Date("2026-12-29T15:00:00.000Z");

    expect(hasPaidActivePlan(trialStore, CONFIG_PAUSA_ON, now)).toBe(false);

    // Contraste: plan pagado vigente SÍ es true
    const paidActiveStore = makeBaseStore({
      plan: "pro",
      subscriptionStatus: "active",
      planExpiresAt: "2027-01-20T11:00:00.000Z",
    });
    expect(hasPaidActivePlan(paidActiveStore, CONFIG_PAUSA_ON, now)).toBe(true);
  });

  it("E5 tienda en pausa o gracia: hasPaidActivePlan es false (ninguna tarjeta dice Plan actual)", () => {
    const store = makeBaseStore({
      plan: "pro",
      subscriptionStatus: "active",
      planExpiresAt: "2027-01-01T11:00:00.000Z",
    });

    const graceNow = new Date("2027-01-02T15:00:00.000Z");
    const pausedNow = new Date("2027-01-05T15:00:00.000Z");

    expect(hasPaidActivePlan(store, CONFIG_PAUSA_ON, graceNow)).toBe(false);
    expect(hasPaidActivePlan(store, CONFIG_PAUSA_ON, pausedNow)).toBe(false);
  });

  it("E6 elegibilidad premios F55 (regla exacta de claim_trial_rewards): Semilla antigua convertida NO es elegible; nueva F55 SÍ", () => {
    expect(F55_TRIAL_REWARDS_CUTOFF).toBe("2026-11-20T00:00:00Z");
    const now = new Date("2026-12-25T15:00:00.000Z");

    const oldSemillaConverted = makeBaseStore({
      createdAt: "2026-09-15T15:00:00.000Z",
      plan: "pro",
      subscriptionStatus: "trial",
      planExpiresAt: "2027-01-01T11:00:00.000Z",
    });
    expect(isEligibleForTrialRewards(oldSemillaConverted, now)).toBe(false);

    const newF55Store = makeBaseStore({
      createdAt: "2026-11-21T10:00:00.000Z",
      plan: "pro",
      subscriptionStatus: "trial",
      planExpiresAt: "2027-01-01T11:00:00.000Z",
    });
    expect(isEligibleForTrialRewards(newF55Store, now)).toBe(true);

    // Expirada tampoco es elegible
    const expiredF55 = makeBaseStore({
      createdAt: "2026-11-21T10:00:00.000Z",
      plan: "pro",
      subscriptionStatus: "trial",
      planExpiresAt: "2026-12-24T11:00:00.000Z",
    });
    expect(isEligibleForTrialRewards(expiredF55, now)).toBe(false);
  });

  it("E7 textos en prueba, gracia y pausa: nunca 'quedan 0 días', prueba menciona fecha y catálogo visible, pausa dice 'Tu catálogo está en pausa'", () => {
    const store = makeBaseStore({
      plan: "pro",
      subscriptionStatus: "trial",
      planExpiresAt: "2027-01-01T11:00:00.000Z",
    });

    // En prueba (29 dic, quedan 3 días)
    const trialNow = new Date("2026-12-29T15:00:00.000Z");
    const trialStep = getNextStep(store, {
      surveyEligible: false,
      accessState: "activa",
      now: trialNow,
    });
    expect(trialStep.principal.description).toContain("para que tu catálogo siga visible");
    expect(trialStep.principal.description).not.toContain("no perder funciones");

    // En gracia (2 ene)
    const graceNow = new Date("2027-01-02T15:00:00.000Z");
    const graceBadge = formatHeroPlanBadge(store, "gracia", graceNow);
    const graceStep = getNextStep(store, {
      surveyEligible: false,
      accessState: "gracia",
      now: graceNow,
    });
    expect(graceBadge).not.toContain("quedan 0 días");
    expect(graceStep.principal.description).toContain("Tu plan venció");
    expect(graceStep.principal.description).toContain("no se pause");
    expect(graceStep.principal.description).not.toContain("quedan 0 días");

    // En pausa (5 ene)
    const pausedNow = new Date("2027-01-05T15:00:00.000Z");
    const pausedBadge = formatHeroPlanBadge(store, "pausa", pausedNow);
    const pausedStep = getNextStep(store, {
      surveyEligible: false,
      accessState: "pausa",
      now: pausedNow,
    });
    expect(pausedBadge).toBe("En pausa");
    expect(pausedStep.principal.title).toBe("Tu catálogo está en pausa");
    expect(pausedStep.principal.description).not.toContain("quedan 0 días");
  });

  it("E8 Productos con plan vencido: nunca muestra 'plan semilla'", () => {
    const store = makeBaseStore({ plan: "pro" });
    expect(formatProductsPlanLabel(store, "pausa", true)).toBe("catálogo en pausa");
    expect(formatProductsPlanLabel(store, "gracia", true)).toBe("plan vencido · en gracia");
    expect(formatProductsPlanLabel(store, "activa", true)).toBe("plan vencido");
    expect(formatProductsPlanLabel(store, "pausa", true).toLowerCase()).not.toContain("semilla");
    expect(formatProductsPlanLabel(store, "gracia", true).toLowerCase()).not.toContain("semilla");
    expect(formatProductsPlanLabel(store, "activa", true).toLowerCase()).not.toContain("semilla");
  });

  it("RF-57.3.6 y RF-57.3.7: CTAs de landing/registro/novedades y etiquetas Semilla (antiguo) en Super", () => {
    const indexSrc = fs.readFileSync(path.resolve(__dirname, "../../routes/index.tsx"), "utf-8");
    expect(indexSrc).not.toContain("Crear Catálogo Gratis");
    expect(indexSrc).not.toContain("Crear Mi Catálogo Gratis");
    expect(indexSrc).not.toContain(">Crear Gratis<");

    const novedadesSrc = fs.readFileSync(
      path.resolve(__dirname, "../../routes/novedades.tsx"),
      "utf-8",
    );
    expect(novedadesSrc).not.toContain("Crear mi catálogo gratis");

    const superFiles = [
      "../../routes/super.encuestas.tsx",
      "../../routes/super.promociones.tsx",
      "../../routes/super.referidos.tsx",
      "../../routes/super.tiendas.tsx",
    ];
    for (const rel of superFiles) {
      const src = fs.readFileSync(path.resolve(__dirname, rel), "utf-8");
      expect(src).toContain("Semilla (antiguo)");
    }
  });
});
