import { describe, it, expect } from "vitest";
import {
  formatSellersHeroBadge,
  isExtraSellerOnlyActive,
  isMainSellerOnlyActive,
  ONLY_ACTIVE_SELLER_NOTE,
  toPersistedSellerRecord,
  validateSellerForm,
} from "../sellers-panel-state";
import type { Seller } from "../types";

describe("F67 Parte 2 · Vendedores (sellers-panel-state)", () => {
  it("RF-67-V1: validateSellerForm rechaza nombre vacío/largo y teléfonos inválidos de 6 dígitos o fijos", () => {
    const emptyName = validateSellerForm({ name: "   ", phone: "987654321", countryIso: "PE" });
    expect(emptyName.ok).toBe(false);
    expect(emptyName.errors.name).toContain("nombre");
    expect(emptyName.errors.phone).toBeUndefined();

    const shortPhone = validateSellerForm({ name: "Dianis", phone: "987654", countryIso: "PE" });
    expect(shortPhone.ok).toBe(false);
    expect(shortPhone.errors.phone).toContain("Perú");

    const landline = validateSellerForm({ name: "Dianis", phone: "014455667", countryIso: "PE" });
    expect(landline.ok).toBe(false);
    expect(landline.errors.phone).toContain("celular con WhatsApp");
  });

  it("RF-67-V2: validateSellerForm normaliza celular peruano y extranjero al formato E.164 sin '+'", () => {
    const pe = validateSellerForm({ name: "  Lucía  ", phone: "988 777 666", countryIso: "PE" });
    expect(pe.ok).toBe(true);
    expect(pe.normalized).toEqual({
      name: "Lucía",
      phone: "51988777666",
      countryIso: "PE",
    });

    const co = validateSellerForm({ name: "Camila", phone: "301 234 5678", countryIso: "CO" });
    expect(co.ok).toBe(true);
    expect(co.normalized).toEqual({
      name: "Camila",
      phone: "573012345678",
      countryIso: "CO",
    });
  });

  it("RF-67-V3: isMainSellerOnlyActive e isExtraSellerOnlyActive detectan cuándo queda un único vendedor activo", () => {
    expect(ONLY_ACTIVE_SELLER_NOTE).toBe("Debe quedar al menos un vendedor atendiendo");

    // Solo principal (sin extras)
    expect(isMainSellerOnlyActive({ mainSellerActive: true, sellers: [] })).toBe(true);

    // Principal + 1 extra inactivo -> principal sigue siendo el único activo
    expect(
      isMainSellerOnlyActive({
        mainSellerActive: true,
        sellers: [{ id: "s1", name: "Lucía", phone: "51988777666", countryIso: "PE", active: false }],
      }),
    ).toBe(true);

    // Principal + 1 extra activo -> ninguno es único activo
    const bothActive = {
      mainSellerActive: true,
      sellers: [{ id: "s1", name: "Lucía", phone: "51988777666", countryIso: "PE", active: true }],
    };
    expect(isMainSellerOnlyActive(bothActive)).toBe(false);
    expect(isExtraSellerOnlyActive(bothActive, "s1")).toBe(false);

    // Principal apagado + 1 extra activo -> ese extra es el único activo
    const onlyExtraActive = {
      mainSellerActive: false,
      sellers: [
        { id: "s1", name: "Lucía", phone: "51988777666", countryIso: "PE", active: true },
        { id: "s2", name: "Camila", phone: "51977666555", countryIso: "PE", active: false },
      ],
    };
    expect(isMainSellerOnlyActive(onlyExtraActive)).toBe(false);
    expect(isExtraSellerOnlyActive(onlyExtraActive, "s1")).toBe(true);
    expect(isExtraSellerOnlyActive(onlyExtraActive, "s2")).toBe(false);
  });

  it("RF-67-V4: toPersistedSellerRecord conserva exactamente las 5 claves y el formato de stores.sellers en producción", () => {
    const seller: Seller = {
      id: "seller_1700000000_abc12",
      name: "Dianis",
      phone: "51987654321",
      countryIso: "pe",
      active: true,
    };

    const persisted = toPersistedSellerRecord(seller);
    expect(Object.keys(persisted).sort()).toEqual(["active", "country_iso", "id", "name", "phone"]);
    expect(persisted).toEqual({
      id: "seller_1700000000_abc12",
      name: "Dianis",
      phone: "51987654321",
      country_iso: "PE",
      active: true,
    });
    expect(persisted.phone).toMatch(/^519\d{8}$/);
  });

  it("RF-67-V5: formatSellersHeroBadge muestra estado correcto según plan", () => {
    expect(formatSellersHeroBadge(false, 1, 1)).toBe("Disponible en Pro");
    expect(formatSellersHeroBadge(true, 2, 3)).toBe("2 de 3 activos");
  });
});
