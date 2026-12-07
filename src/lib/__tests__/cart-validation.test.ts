import { describe, it, expect } from "vitest";
import { validateCartLines, isCartLineAvailable } from "../cart-validation";
import type { CartItem } from "../cart-store";
import type { Product } from "../types";

const baseProduct: Product = {
  id: "prod-polo",
  name: "Polo X",
  price: 50,
  categoryId: "cat-1",
  image: "polo.webp",
  visible: true,
  variations: [
    { id: "var-azul", name: "Azul", price: 50, image: null },
    { id: "var-verde", name: "Verde", price: 65, image: "verde.webp" },
  ],
};

describe("F65 · validateCartLines", () => {
  it("E1 variante_no_disponible: variante borrada queda marcada y con effectivePrice null", () => {
    const cart: CartItem[] = [
      {
        productId: "prod-polo",
        qty: 2,
        variationId: "var-rojo",
        variationName: "Rojo",
        variationPrice: 55,
      },
      {
        productId: "prod-polo",
        qty: 1,
        variationId: "var-azul",
        variationName: "Azul",
        variationPrice: 50,
      },
    ];

    const lines = validateCartLines(cart, [baseProduct]);
    expect(lines).toHaveLength(2);

    expect(lines[0].status).toBe("variante_no_disponible");
    expect(lines[0].variationName).toBe("Rojo");
    expect(lines[0].effectivePrice).toBeNull();
    expect(lines[0].totalProductQty).toBe(0);

    expect(lines[1].status).toBe("ok");
    expect(lines[1].effectivePrice).toBe(50);
    expect(lines[1].totalProductQty).toBe(1);
  });

  it("E2 precio_cambiado: variante con precio actualizado usa el precio nuevo", () => {
    const cart: CartItem[] = [
      {
        productId: "prod-polo",
        qty: 3,
        variationId: "var-verde",
        variationName: "Verde",
        variationPrice: 55,
      },
    ];

    const lines = validateCartLines(cart, [baseProduct]);
    expect(lines).toHaveLength(1);
    expect(lines[0].status).toBe("precio_cambiado");
    expect(lines[0].basePrice).toBe(65);
    expect(lines[0].effectivePrice).toBe(65);
  });

  it("E3 ok: variante existente sin cambios y producto sin variante permanecen ok", () => {
    const cart: CartItem[] = [
      {
        productId: "prod-polo",
        qty: 1,
        variationId: "var-azul",
        variationName: "Azul",
        variationPrice: 50,
      },
      {
        productId: "prod-simple",
        qty: 2,
      },
    ];
    const simpleProduct: Product = {
      id: "prod-simple",
      name: "Gorra",
      price: 30,
      categoryId: "cat-1",
      image: "gorra.webp",
      visible: true,
    };

    const lines = validateCartLines(cart, [baseProduct, simpleProduct]);
    expect(lines).toHaveLength(2);
    expect(lines[0].status).toBe("ok");
    expect(lines[0].effectivePrice).toBe(50);
    expect(lines[1].status).toBe("ok");
    expect(lines[1].effectivePrice).toBe(30);
  });

  it("E4 producto borrado: sin opciones se omite; confirmado no disponible se marca producto_no_disponible", () => {
    const cart: CartItem[] = [
      {
        productId: "prod-inexistente",
        qty: 1,
        variationId: "var-x",
        variationName: "X",
        variationPrice: 40,
      },
    ];

    expect(validateCartLines(cart, [baseProduct])).toHaveLength(0);

    const confirmed = validateCartLines(cart, [baseProduct], null, {
      confirmedUnavailableIds: new Set(["prod-inexistente"]),
    });
    expect(confirmed).toHaveLength(1);
    expect(confirmed[0].status).toBe("producto_no_disponible");
    expect(confirmed[0].product.name).toBe("Un producto de tu pedido");
    expect(confirmed[0].effectivePrice).toBeNull();
    expect(isCartLineAvailable(confirmed[0])).toBe(false);

    const confirmedWithName = validateCartLines(
      [{ ...cart[0], productName: "Casaca Negra", productImage: "casaca.webp" }],
      [baseProduct],
      null,
      { confirmedUnavailableIds: new Set(["prod-inexistente"]) },
    );
    expect(confirmedWithName[0].product.name).toBe("Casaca Negra");
    expect(confirmedWithName[0].product.image).toBe("casaca.webp");

    const unverified = validateCartLines(cart, [baseProduct], null, {
      unverifiedIds: new Set(["prod-inexistente"]),
    });
    expect(unverified).toHaveLength(1);
    expect(unverified[0].status).toBe("sin_verificar");
    expect(isCartLineAvailable(unverified[0])).toBe(false);
  });
});
