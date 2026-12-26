import { describe, it, expect } from "vitest";
import {
  INVALID_INVITE_MESSAGE,
  NETWORK_ERROR_INVITE_MESSAGE,
  formatInviteDuration,
  getRegisterOfferCopy,
  type RegisterInviteState,
} from "@/lib/register-offer";
import {
  REGISTER_ERROR_MESSAGES,
  classifyRegisterError,
} from "@/lib/register-errors";
import { PLANS, type PlanId } from "@/lib/types";

describe("F74 · Oferta, invitación y clasificación de errores del registro", () => {
  it("E3 · Cambia el precio en PLANS y cambia el texto de oferta en Pantalla 1 y Pantalla 5", () => {
    const customPlans = {
      ...PLANS,
      emprendedor: { ...PLANS.emprendedor, price: 24.9 },
      pro: { ...PLANS.pro, price: 49.9 },
    };

    const sinPlan = getRegisterOfferCopy({
      requestedPlan: null,
      inviteState: { status: "none" },
      plans: customPlans,
    });
    expect(sinPlan.showStep1Offer).toBe(true);
    expect(sinPlan.step1Title).toBe("Prueba 7 días gratis, sin tarjeta");
    expect(sinPlan.step1Body).toContain("S/ 24.90");
    expect(sinPlan.step5OfferText).toContain("S/ 24.90");

    const conPro = getRegisterOfferCopy({
      requestedPlan: "pro",
      inviteState: { status: "none" },
      plans: customPlans,
    });
    expect(conPro.step1Body).toContain("Catálogo Pro");
    expect(conPro.step1Body).toContain("S/ 49.90");
    expect(conPro.step5OfferText).toContain("Catálogo Pro");
    expect(conPro.step5OfferText).toContain("S/ 49.90");
  });

  it("E13 · Mientras la invitación carga (status='loading'), no muestra oferta general ni aviso de vencida", () => {
    const copy = getRegisterOfferCopy({
      requestedPlan: "pro",
      inviteState: { status: "loading" },
    });
    expect(copy.showStep1Offer).toBe(false);
    expect(copy.step1Title).toBe("");
    expect(copy.step1Body).toBe("");
    expect(copy.invalidInviteMessage).toBeNull();
    expect(copy.networkErrorInviteMessage).toBeNull();
  });

  it("E14 · Error de red al verificar invitación NO dice que venció", () => {
    const copy = getRegisterOfferCopy({
      requestedPlan: null,
      inviteState: { status: "network_error" },
    });
    expect(copy.showStep1Offer).toBe(false);
    expect(copy.invalidInviteMessage).toBeNull();
    expect(copy.networkErrorInviteMessage).toBe(NETWORK_ERROR_INVITE_MESSAGE);
    expect(copy.networkErrorInviteMessage?.toLowerCase()).not.toContain("vencid");
    expect(copy.networkErrorInviteMessage?.toLowerCase()).not.toContain("ya no es válida");
  });

  it("E15 · Las 7 entradas mantienen coherencia total de plan y precio entre P1 y P5, sin Plan Semilla", () => {
    const cases: Array<{
      label: string;
      requestedPlan: PlanId | null;
      inviteState: RegisterInviteState;
      expectStep1Offer: boolean;
      expectedPlanInBoth?: string;
      expectedPriceInBoth?: string;
      expectNo7DaysInP5Hint?: boolean;
      expectInvalidBanner?: boolean;
    }> = [
      {
        label: "Sin nada",
        requestedPlan: null,
        inviteState: { status: "none" },
        expectStep1Offer: true,
        expectedPriceInBoth: `S/ ${PLANS.emprendedor.price.toFixed(2)}`,
      },
      {
        label: "?plan=emprendedor",
        requestedPlan: "emprendedor",
        inviteState: { status: "none" },
        expectStep1Offer: true,
        expectedPlanInBoth: PLANS.emprendedor.name,
        expectedPriceInBoth: `S/ ${PLANS.emprendedor.price.toFixed(2)}`,
      },
      {
        label: "?plan=pro",
        requestedPlan: "pro",
        inviteState: { status: "none" },
        expectStep1Offer: true,
        expectedPlanInBoth: PLANS.pro.name,
        expectedPriceInBoth: `S/ ${PLANS.pro.price.toFixed(2)}`,
      },
      {
        label: "?plan=ilimitado",
        requestedPlan: "ilimitado",
        inviteState: { status: "none" },
        expectStep1Offer: true,
        expectedPlanInBoth: PLANS.ilimitado.name,
        expectedPriceInBoth: `S/ ${PLANS.ilimitado.price.toFixed(2)}`,
      },
      {
        label: "?invite= con prueba (15 días Emprendedor)",
        requestedPlan: null,
        inviteState: {
          status: "valid",
          plan: "emprendedor",
          isTrial: true,
          durationText: "15 días",
          customPrice: null,
        },
        expectStep1Offer: false,
        expectNo7DaysInP5Hint: true,
      },
      {
        label: "?invite= sin prueba (3 meses Pro)",
        requestedPlan: null,
        inviteState: {
          status: "valid",
          plan: "pro",
          isTrial: false,
          durationText: "3 meses",
          customPrice: null,
        },
        expectStep1Offer: false,
        expectNo7DaysInP5Hint: true,
      },
      {
        label: "?invite= vencida",
        requestedPlan: null,
        inviteState: { status: "invalid" },
        expectStep1Offer: true,
        expectedPriceInBoth: `S/ ${PLANS.emprendedor.price.toFixed(2)}`,
        expectInvalidBanner: true,
      },
    ];

    for (const c of cases) {
      const copy = getRegisterOfferCopy({
        requestedPlan: c.requestedPlan,
        inviteState: c.inviteState,
      });

      expect(copy.showStep1Offer, c.label).toBe(c.expectStep1Offer);
      expect(copy.step5OfferText, c.label).not.toMatch(/Plan Semilla/i);
      expect(copy.step1Body, c.label).not.toMatch(/Plan Semilla/i);

      if (c.expectedPlanInBoth) {
        expect(copy.step1Body, c.label).toContain(c.expectedPlanInBoth);
        expect(copy.step5OfferText, c.label).toContain(c.expectedPlanInBoth);
      }
      if (c.expectedPriceInBoth) {
        expect(copy.step1Body, c.label).toContain(c.expectedPriceInBoth);
        expect(copy.step5OfferText, c.label).toContain(c.expectedPriceInBoth);
      }
      if (c.expectNo7DaysInP5Hint) {
        expect(copy.step5Hint, c.label).not.toContain("7 días");
      }
      if (c.expectInvalidBanner) {
        expect(copy.invalidInviteMessage, c.label).toBe(INVALID_INVITE_MESSAGE);
      } else {
        expect(copy.invalidInviteMessage, c.label).toBeNull();
      }
    }
  });

  it("Ajuste 3 · Invitación histórica con plan='semilla' se trata como flujo normal de 7 días sin nombrar Semilla", () => {
    const copy = getRegisterOfferCopy({
      requestedPlan: null,
      inviteState: {
        status: "valid",
        plan: "semilla",
        isTrial: false,
        durationText: "1 mes",
        customPrice: null,
      },
    });
    expect(copy.showStep1Offer).toBe(true);
    expect(copy.step1Title).toBe("Prueba 7 días gratis, sin tarjeta");
    expect(copy.step5OfferText).toContain("7 días de Pro gratis");
    expect(copy.step5OfferText).not.toMatch(/semilla/i);
  });

  it("formatInviteDuration formatea singular y plural correctamente", () => {
    expect(formatInviteDuration("days", 1, 0)).toBe("1 día");
    expect(formatInviteDuration("days", 15, 0)).toBe("15 días");
    expect(formatInviteDuration("months", 1, 1)).toBe("1 mes");
    expect(formatInviteDuration("months", 3, 3)).toBe("3 meses");
  });

  it("E11 · classifyRegisterError nunca expone Supabase ni err.message crudo en inglés", () => {
    expect(classifyRegisterError({ status: 429, message: "over_email_send_rate_limit" })).toBe(
      REGISTER_ERROR_MESSAGES.rateLimit,
    );
    expect(classifyRegisterError({ message: "Email rate limit exceeded" })).toBe(
      REGISTER_ERROR_MESSAGES.rateLimit,
    );
    expect(classifyRegisterError({ message: "User already registered" })).toBe(
      REGISTER_ERROR_MESSAGES.emailAlreadyRegistered,
    );
    expect(classifyRegisterError(new Error("EMAIL_ALREADY_REGISTERED"))).toBe(
      REGISTER_ERROR_MESSAGES.emailAlreadyRegistered,
    );
    expect(classifyRegisterError(new Error("AUTO_SIGNIN_FAILED"))).toBe(
      REGISTER_ERROR_MESSAGES.autoSignInFailed,
    );
    expect(classifyRegisterError({ message: "duplicate key value violates stores_slug_key" })).toBe(
      REGISTER_ERROR_MESSAGES.slugTaken,
    );
    expect(classifyRegisterError({ message: "categories_pkey" })).toBe(
      REGISTER_ERROR_MESSAGES.categoryConflict,
    );
    // E18: categories_pkey con código 23505 devuelve su propio mensaje, no el de slug
    expect(
      classifyRegisterError({
        code: "23505",
        message: 'duplicate key value violates unique constraint "categories_pkey"',
      }),
    ).toBe(REGISTER_ERROR_MESSAGES.categoryConflict);
    expect(classifyRegisterError({ code: "23505", message: "unique_violation" })).toBe(
      REGISTER_ERROR_MESSAGES.slugTaken,
    );
    expect(classifyRegisterError(new TypeError("Failed to fetch"))).toBe(
      REGISTER_ERROR_MESSAGES.network,
    );
    expect(classifyRegisterError({ message: "Password should be at least 6 characters." })).toBe(
      "Tu contraseña debe tener al menos 6 caracteres.",
    );
    expect(classifyRegisterError({ message: "Password should be at least 8 characters." })).toBe(
      "Tu contraseña debe tener al menos 8 caracteres.",
    );
    expect(classifyRegisterError({ message: "Weak password policy error" })).toBe(
      REGISTER_ERROR_MESSAGES.weakPassword,
    );
    expect(
      classifyRegisterError({ message: "Unable to validate email address: invalid format" }),
    ).toBe(REGISTER_ERROR_MESSAGES.invalidEmail);

    // Error desconocido en inglés: jamás se devuelve el texto crudo
    const rawUnknown = "Unexpected PostgREST schema cache error on Supabase instance";
    const classified = classifyRegisterError({ message: rawUnknown });
    expect(classified).toBe(REGISTER_ERROR_MESSAGES.generic);
    expect(classified.toLowerCase()).not.toContain("supabase");
    expect(classified).not.toContain("PostgREST");
  });

  it("E18 · categories_pkey con código 23505 devuelve su propio mensaje y no el de slug", () => {
    expect(
      classifyRegisterError({
        code: "23505",
        message: 'duplicate key value violates unique constraint "categories_pkey"',
      }),
    ).toBe(REGISTER_ERROR_MESSAGES.categoryConflict);
  });
});
