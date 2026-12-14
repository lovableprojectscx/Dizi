import { describe, expect, it } from "vitest";
import {
  BONO_NAVIDENO_ENDS_AT,
  BONO_NAVIDENO_IMAGE_ALT,
  BONO_NAVIDENO_IMAGE_SRC,
  buildBonoNavidenoWhatsAppMessage,
  buildBonoNavidenoWhatsAppUrl,
  getBonoNavidenoStorageKey,
  getLimaDateKey,
  hasSeenBonoNavidenoToday,
  isBienvenidaModalActive,
  isBonoNavidenoActive,
  isDayZeroWithoutProducts,
  markBonoNavidenoSeenToday,
  shouldPreloadBonoNavideno,
  shouldShowBonoNavideno,
  type BonoNavidenoStoreInput,
} from "@/lib/bono-navideno";
import type { AppConfigState } from "@/lib/access-state";
import { DIZI_SUPPORT_PHONE } from "@/lib/whatsapp";

const NOW_ACTIVE = new Date("2026-12-11T16:00:00-05:00"); // 11 dic 2026 16:00 Lima
const CONFIG_DEFAULT: AppConfigState = {
  pausaActiva: false,
  pausaDesde: null,
  semillaFin: "2026-12-25",
};

function makeStore(overrides: Partial<BonoNavidenoStoreInput> = {}): BonoNavidenoStoreInput {
  return {
    id: "store-1",
    name: "Tienda Prueba",
    slug: "tienda-prueba",
    plan: "semilla",
    planExpiresAt: null,
    subscriptionStatus: "active",
    active: true,
    esInterna: false,
    ...overrides,
  };
}

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

describe("F69 — Bono navideño (lógica pura)", () => {
  describe("E1: Elegibilidad por tipo de tienda", () => {
    it("lo ve una tienda Semilla", () => {
      const store = makeStore({ plan: "semilla", subscriptionStatus: "active" });
      expect(shouldShowBonoNavideno(store, CONFIG_DEFAULT, { now: NOW_ACTIVE })).toBe(true);
    });

    it("lo ve una tienda en prueba vigente (trial)", () => {
      const store = makeStore({
        plan: "pro",
        subscriptionStatus: "trial",
        planExpiresAt: "2026-12-18T12:00:00Z",
      });
      expect(shouldShowBonoNavideno(store, CONFIG_DEFAULT, { now: NOW_ACTIVE })).toBe(true);
    });

    it("lo ve una tienda con prueba vencida (en gracia y fuera de gracia)", () => {
      const trialGrace = makeStore({
        plan: "pro",
        subscriptionStatus: "trial",
        planExpiresAt: "2026-12-10T12:00:00Z",
      });
      const trialExpired = makeStore({
        plan: "pro",
        subscriptionStatus: "trial",
        planExpiresAt: "2026-12-01T12:00:00Z",
      });
      expect(shouldShowBonoNavideno(trialGrace, CONFIG_DEFAULT, { now: NOW_ACTIVE })).toBe(true);
      expect(shouldShowBonoNavideno(trialExpired, CONFIG_DEFAULT, { now: NOW_ACTIVE })).toBe(true);
    });

    it("lo ve una tienda pagada vencida (incluyendo dentro de 3 días de gracia con pausaActiva=false)", () => {
      const paidInGrace = makeStore({
        plan: "pro",
        subscriptionStatus: "active",
        planExpiresAt: "2026-12-10T12:00:00Z",
      });
      const paidExpired = makeStore({
        plan: "emprendedor",
        subscriptionStatus: "active",
        planExpiresAt: "2026-12-01T12:00:00Z",
      });
      const paidPaused = makeStore({
        plan: "pro",
        subscriptionStatus: "active",
        planExpiresAt: "2026-12-01T12:00:00Z",
      });
      const paidCancelled = makeStore({
        plan: "pro",
        subscriptionStatus: "cancelled",
        planExpiresAt: "2026-12-20T12:00:00Z",
      });

      expect(shouldShowBonoNavideno(paidInGrace, CONFIG_DEFAULT, { now: NOW_ACTIVE })).toBe(true);
      expect(shouldShowBonoNavideno(paidExpired, CONFIG_DEFAULT, { now: NOW_ACTIVE })).toBe(true);
      expect(
        shouldShowBonoNavideno(
          paidPaused,
          { pausaActiva: true, pausaDesde: "2026-11-24T00:00:00Z", semillaFin: "2026-12-25" },
          { now: NOW_ACTIVE },
        ),
      ).toBe(true);
      expect(shouldShowBonoNavideno(paidCancelled, CONFIG_DEFAULT, { now: NOW_ACTIVE })).toBe(true);
    });

    it("NUNCA lo ve una tienda pagando al día (Emprendedor, Pro o Ilimitado vigente)", () => {
      for (const plan of ["emprendedor", "pro", "ilimitado"] as const) {
        const store = makeStore({
          plan,
          subscriptionStatus: "active",
          planExpiresAt: "2027-01-10T12:00:00Z",
        });
        expect(shouldShowBonoNavideno(store, CONFIG_DEFAULT, { now: NOW_ACTIVE })).toBe(false);
      }
    });

    it("NUNCA lo ve una tienda interna (es_interna=true, *-demo, zz-* o ilimitado sin vencimiento)", () => {
      const cases = [
        makeStore({ esInterna: true, plan: "semilla" }),
        makeStore({ es_interna: true, plan: "semilla" }),
        makeStore({ slug: "floreria-demo", plan: "semilla" }),
        makeStore({ slug: "zz-audit-test", plan: "semilla" }),
        makeStore({ plan: "ilimitado", planExpiresAt: null }),
      ];
      for (const store of cases) {
        expect(shouldShowBonoNavideno(store, CONFIG_DEFAULT, { now: NOW_ACTIVE })).toBe(false);
      }
    });

    it("NUNCA lo ve un superadmin impersonando ni una tienda inactiva/suspendida", () => {
      const store = makeStore({ plan: "semilla" });
      expect(
        shouldShowBonoNavideno(store, CONFIG_DEFAULT, { impersonating: true, now: NOW_ACTIVE }),
      ).toBe(false);
      expect(
        shouldShowBonoNavideno(makeStore({ plan: "semilla", active: false }), CONFIG_DEFAULT, {
          now: NOW_ACTIVE,
        }),
      ).toBe(false);
      expect(shouldShowBonoNavideno(null, CONFIG_DEFAULT, { now: NOW_ACTIVE })).toBe(false);
    });
  });

  describe("E2: Fecha límite en UNA constante (America/Lima)", () => {
    it("la constante apunta al 24 dic 2026 23:59:59 hora Lima (-05:00)", () => {
      expect(BONO_NAVIDENO_ENDS_AT).toBe("2026-12-24T23:59:59-05:00");
    });

    it("está activo el 24 dic 23:59 Lima y se apaga el 25 dic 00:00 Lima", () => {
      const lastSecondLima = new Date("2026-12-24T23:59:59-05:00");
      const firstSecondAfterLima = new Date("2026-12-25T00:00:00-05:00"); // 2026-12-25T05:00:00Z

      expect(isBonoNavidenoActive(lastSecondLima)).toBe(true);
      expect(isBonoNavidenoActive(firstSecondAfterLima)).toBe(false);

      const store = makeStore({ plan: "semilla" });
      expect(shouldShowBonoNavideno(store, CONFIG_DEFAULT, { now: lastSecondLima })).toBe(true);
      expect(shouldShowBonoNavideno(store, CONFIG_DEFAULT, { now: firstSecondAfterLima })).toBe(
        false,
      );
    });
  });

  describe("E3: Frecuencia máxima 1 vez al día por tienda (fecha Lima en localStorage)", () => {
    it("calcula la fecha calendario en America/Lima incluso cerca de medianoche UTC", () => {
      // 2026-12-12T03:30:00Z corresponde a 2026-12-11 22:30 en Lima
      expect(getLimaDateKey(new Date("2026-12-12T03:30:00Z"))).toBe("2026-12-11");
      // 2026-12-12T05:00:00Z corresponde a 2026-12-12 00:00 en Lima
      expect(getLimaDateKey(new Date("2026-12-12T05:00:00Z"))).toBe("2026-12-12");
    });

    it("bloquea reapertura el mismo día Lima, permite al día siguiente y separa por tienda", () => {
      const storage = makeMemoryStorage();
      const day1Morning = new Date("2026-12-11T09:00:00-05:00");
      const day1Night = new Date("2026-12-11T23:45:00-05:00");
      const day2Morning = new Date("2026-12-12T00:05:00-05:00");

      expect(hasSeenBonoNavidenoToday("store-A", day1Morning, storage)).toBe(false);

      markBonoNavidenoSeenToday("store-A", day1Morning, storage);
      expect(storage.dump()[getBonoNavidenoStorageKey("store-A")]).toBe("2026-12-11");

      // Mismo día más tarde: ya visto
      expect(hasSeenBonoNavidenoToday("store-A", day1Night, storage)).toBe(true);
      // Otra tienda el mismo día: aún no visto
      expect(hasSeenBonoNavidenoToday("store-B", day1Night, storage)).toBe(false);
      // Día siguiente en Lima: vuelve a ser elegible
      expect(hasSeenBonoNavidenoToday("store-A", day2Morning, storage)).toBe(false);
    });
  });

  describe("E4: WhatsApp y metadatos del flyer", () => {
    it("construye el enlace con DIZI_SUPPORT_PHONE, nombre, enlace de tienda y 'quiero el bono navideño'", () => {
      const store = { name: "Moda Bella", slug: "moda-bella" };
      const msg = buildBonoNavidenoWhatsAppMessage(store, "https://dizi.idenza.site");
      expect(msg).toContain("Moda Bella");
      expect(msg).toContain("https://dizi.idenza.site/t/moda-bella");
      expect(msg.toLowerCase()).toContain("quiero el bono navideño");

      const url = buildBonoNavidenoWhatsAppUrl(store, "https://dizi.idenza.site");
      expect(url.startsWith(`https://wa.me/${DIZI_SUPPORT_PHONE}?text=`)).toBe(true);
      expect(decodeURIComponent(url.split("?text=")[1])).toBe(msg);
    });

    it("apunta al archivo WebP optimizado y conserva texto alternativo descriptivo", () => {
      expect(BONO_NAVIDENO_IMAGE_SRC).toBe("/images/promos/bono-navideno-2026.webp");
      expect(BONO_NAVIDENO_IMAGE_ALT).toContain("50%");
      expect(BONO_NAVIDENO_IMAGE_ALT).toContain("S/ 9.95");
      expect(BONO_NAVIDENO_IMAGE_ALT).toContain("S/ 19.95");
      expect(BONO_NAVIDENO_IMAGE_ALT).toContain("S/ 34.95");
      expect(BONO_NAVIDENO_IMAGE_ALT).toContain("24 de diciembre");
    });
  });

  describe("E5: Precarga temprana del flyer (shouldPreloadBonoNavideno)", () => {
    it("precarga cuando la tienda es elegible y no lo vio hoy, o mientras carga la tienda si la promo sigue activa", () => {
      const storage = makeMemoryStorage();
      const semilla = makeStore({ id: "s-semilla", plan: "semilla" });
      expect(
        shouldPreloadBonoNavideno(semilla, CONFIG_DEFAULT, { now: NOW_ACTIVE, storage }),
      ).toBe(true);

      // Mientras stores aún no termina de cargar (!store): podría ser elegible
      expect(
        shouldPreloadBonoNavideno(undefined, CONFIG_DEFAULT, {
          now: NOW_ACTIVE,
          storeId: "s-semilla",
          storage,
        }),
      ).toBe(true);
    });

    it("NO precarga si ya lo vio hoy, si paga al día, si es interna, si está impersonando o si ya venció", () => {
      const storage = makeMemoryStorage();
      markBonoNavidenoSeenToday("s-seen", NOW_ACTIVE, storage);

      expect(
        shouldPreloadBonoNavideno(makeStore({ id: "s-seen", plan: "semilla" }), CONFIG_DEFAULT, {
          now: NOW_ACTIVE,
          storage,
        }),
      ).toBe(false);
      expect(
        shouldPreloadBonoNavideno(undefined, CONFIG_DEFAULT, {
          now: NOW_ACTIVE,
          storeId: "s-seen",
          storage,
        }),
      ).toBe(false);
      expect(
        shouldPreloadBonoNavideno(
          makeStore({
            id: "s-paid",
            plan: "pro",
            subscriptionStatus: "active",
            planExpiresAt: "2027-01-10T12:00:00Z",
          }),
          CONFIG_DEFAULT,
          { now: NOW_ACTIVE, storage },
        ),
      ).toBe(false);
      expect(
        shouldPreloadBonoNavideno(makeStore({ id: "s-int", esInterna: true }), CONFIG_DEFAULT, {
          now: NOW_ACTIVE,
          storage,
        }),
      ).toBe(false);
      expect(
        shouldPreloadBonoNavideno(makeStore({ id: "s-imp", plan: "semilla" }), CONFIG_DEFAULT, {
          impersonating: true,
          now: NOW_ACTIVE,
          storage,
        }),
      ).toBe(false);
      expect(
        shouldPreloadBonoNavideno(makeStore({ id: "s-exp", plan: "semilla" }), CONFIG_DEFAULT, {
          now: new Date("2026-12-25T00:00:00-05:00"),
          storage,
        }),
      ).toBe(false);
    });
  });

  describe("F67-P3A: Bloqueo en bienvenida=1 y en día 0 sin productos", () => {
    it("isBienvenidaModalActive detecta únicamente /admin/productos con bienvenida=1", () => {
      expect(isBienvenidaModalActive("/admin/productos", "?bienvenida=1")).toBe(true);
      expect(isBienvenidaModalActive("/admin/productos", '?bienvenida="1"')).toBe(true);
      expect(isBienvenidaModalActive("/admin/productos", "?foo=bar")).toBe(false);
      expect(isBienvenidaModalActive("/admin/dashboard", "?bienvenida=1")).toBe(false);
      expect(isBienvenidaModalActive("/admin/productos", "")).toBe(false);
    });

    it("isDayZeroWithoutProducts bloquea tienda creada hoy (hora Lima) con 0 productos, pero NO con >= 1 producto o en día posterior", () => {
      const dayZeroEmpty = makeStore({
        plan: "pro",
        subscriptionStatus: "trial",
        planExpiresAt: "2026-12-18T12:00:00Z",
        createdAt: "2026-12-11T08:00:00-05:00",
        products: [],
      });
      const dayZeroWithProd = makeStore({
        plan: "pro",
        subscriptionStatus: "trial",
        planExpiresAt: "2026-12-18T12:00:00Z",
        createdAt: "2026-12-11T08:00:00-05:00",
        products: [{ id: "p1" }],
      });
      const dayOneEmpty = makeStore({
        plan: "pro",
        subscriptionStatus: "trial",
        planExpiresAt: "2026-12-18T12:00:00Z",
        createdAt: "2026-12-10T18:00:00-05:00",
        products: [],
      });

      expect(isDayZeroWithoutProducts(dayZeroEmpty, NOW_ACTIVE)).toBe(true);
      expect(isDayZeroWithoutProducts(dayZeroWithProd, NOW_ACTIVE)).toBe(false);
      expect(isDayZeroWithoutProducts(dayOneEmpty, NOW_ACTIVE)).toBe(false);

      expect(shouldShowBonoNavideno(dayZeroEmpty, CONFIG_DEFAULT, { now: NOW_ACTIVE })).toBe(false);
      expect(shouldShowBonoNavideno(dayZeroWithProd, CONFIG_DEFAULT, { now: NOW_ACTIVE })).toBe(true);
      expect(shouldShowBonoNavideno(dayOneEmpty, CONFIG_DEFAULT, { now: NOW_ACTIVE })).toBe(true);
    });

    it("shouldShowBonoNavideno y shouldPreloadBonoNavideno devuelven false cuando hasWelcomeModal=true", () => {
      const store = makeStore({
        plan: "pro",
        subscriptionStatus: "trial",
        planExpiresAt: "2026-12-18T12:00:00Z",
        createdAt: "2026-12-10T12:00:00Z",
        products: [{ id: "p1" }],
      });
      expect(
        shouldShowBonoNavideno(store, CONFIG_DEFAULT, { now: NOW_ACTIVE, hasWelcomeModal: true }),
      ).toBe(false);
      expect(
        shouldPreloadBonoNavideno(store, CONFIG_DEFAULT, { now: NOW_ACTIVE, hasWelcomeModal: true }),
      ).toBe(false);
    });
  });
});
