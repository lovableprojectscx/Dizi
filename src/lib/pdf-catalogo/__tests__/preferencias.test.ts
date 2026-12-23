import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  clavePreferenciasPdf,
  guardarPreferenciasPdf,
  leerPreferenciasPdf,
  limpiarPreferenciasPdf,
} from "../preferencias";

describe("pdf-catalogo/preferencias", () => {
  const storeId = "store-abc-123";
  let storageMap: Map<string, string>;

  beforeEach(() => {
    storageMap = new Map<string, string>();
    const mockStorage: Storage = {
      get length() {
        return storageMap.size;
      },
      clear: () => storageMap.clear(),
      getItem: (key: string) => storageMap.get(key) ?? null,
      key: (index: number) => Array.from(storageMap.keys())[index] ?? null,
      removeItem: (key: string) => {
        storageMap.delete(key);
      },
      setItem: (key: string, value: string) => {
        storageMap.set(key, String(value));
      },
    };
    vi.stubGlobal("window", { localStorage: mockStorage });
  });

  it("usa la clave dizi_pdf_<storeId> y guarda/lee preferencias válidas", () => {
    expect(clavePreferenciasPdf(storeId)).toBe("dizi_pdf_store-abc-123");

    guardarPreferenciasPdf(storeId, {
      estilo: "arco",
      color: "#A43B2E",
      fotoPortada: "https://cdn.example.com/foto1.webp",
      frase: "Moda peruana hecha con cariño",
      campana: "VERANO 2027",
    });

    const leido = leerPreferenciasPdf(storeId, ["https://cdn.example.com/foto1.webp"]);
    expect(leido).toEqual({
      estilo: "arco",
      color: "#a43b2e",
      fotoPortada: "https://cdn.example.com/foto1.webp",
      frase: "Moda peruana hecha con cariño",
      campana: "VERANO 2027",
    });
  });

  it("ignora estilo desconocido, color inválido y foto de portada borrada", () => {
    storageMap.set(
      clavePreferenciasPdf(storeId),
      JSON.stringify({
        estilo: "inexistente",
        color: "#fff",
        fotoPortada: "https://cdn.example.com/borrada.webp",
        frase: "x".repeat(80),
        campana: "y".repeat(40),
      }),
    );

    const leido = leerPreferenciasPdf(storeId, new Set(["https://cdn.example.com/vigente.webp"]));
    expect(leido.estilo).toBeUndefined();
    expect(leido.color).toBeUndefined();
    expect(leido.fotoPortada).toBeUndefined();
    expect(leido.frase).toHaveLength(60);
    expect(leido.campana).toHaveLength(24);
  });

  it("limpiarPreferenciasPdf borra la clave de la tienda", () => {
    guardarPreferenciasPdf(storeId, { estilo: "postal", color: "#123456" });
    expect(storageMap.has(clavePreferenciasPdf(storeId))).toBe(true);
    limpiarPreferenciasPdf(storeId);
    expect(storageMap.has(clavePreferenciasPdf(storeId))).toBe(false);
    expect(leerPreferenciasPdf(storeId)).toEqual({});
  });

  it("soporta localStorage bloqueado (SecurityError) y JSON corrupto sin lanzar", () => {
    storageMap.set(clavePreferenciasPdf(storeId), "{no es json");
    expect(leerPreferenciasPdf(storeId)).toEqual({});

    vi.stubGlobal("window", {
      get localStorage() {
        throw new DOMException("Blocked", "SecurityError");
      },
    });
    expect(() => guardarPreferenciasPdf(storeId, { estilo: "vitrina" })).not.toThrow();
    expect(leerPreferenciasPdf(storeId)).toEqual({});
    expect(() => limpiarPreferenciasPdf(storeId)).not.toThrow();
  });
});
