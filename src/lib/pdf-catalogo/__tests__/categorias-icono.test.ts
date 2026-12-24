import { describe, expect, it } from "vitest";
import type { Store } from "@/lib/types";
import { construirDatosPdf } from "../datos";

const tienda = (nombres: string[]) =>
  ({
    id: "s",
    slug: "zz-iconos",
    name: "Tienda",
    phone: "51999111222",
    countryIso: "PE",
    plan: "pro",
    planExpiresAt: "2099-12-31T00:00:00Z",
    niche: "general",
    sellers: [],
    categories: nombres.map((name, i) => ({ id: `c${i}`, name })),
    products: nombres.map((_, i) => ({
      id: `p${i}`,
      name: `Producto ${i}`,
      price: 10,
      categoryId: `c${i}`,
      image: "https://x.test/a.webp",
      visible: true,
      sortOrder: i,
      variations: [],
    })),
  }) as unknown as Store;

describe("F75: categorías guardadas como Nombre|icono", () => {
  it("no imprime la clave del ícono en el título, el índice ni el producto", () => {
    const datos = construirDatosPdf(tienda(["Hombre Redondo|shirt", "4 prendas x s/.100|shirt", "Vans", "|gem"]));
    const esperado = ["Hombre Redondo", "4 prendas x s/.100", "Vans", "Categoría"];
    expect(datos.categorias.map((c) => c.nombre)).toEqual(esperado);
    expect(datos.categorias.flatMap((c) => c.productos.map((p) => p.categoriaNombre))).toEqual(esperado);
  });
});
