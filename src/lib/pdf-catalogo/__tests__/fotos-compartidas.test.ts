import { afterEach, describe, expect, it, vi } from "vitest";
import { descargarFotoBlob } from "../fotos";

describe("F75-P2 §1: descargas compartidas y cancelación independiente en fotos.ts", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("1a) A cancela mientras B espera la misma foto → B recibe el Blob sin AbortError", async () => {
    let resolverFetch!: (res: Response) => void;
    let senalFetch: AbortSignal | undefined;

    vi.spyOn(globalThis, "fetch").mockImplementation((_input, init) => {
      senalFetch = init?.signal ?? undefined;
      return new Promise<Response>((resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
        resolverFetch = resolve;
      });
    });

    const cache = new Map<string, Blob>();
    const ctrlA = new AbortController();
    const ctrlB = new AbortController();
    const url = "https://cdn.example.com/foto-1a.webp";

    const promA = descargarFotoBlob(url, null, { cache, signal: ctrlA.signal });
    const promB = descargarFotoBlob(url, null, { cache, signal: ctrlB.signal });

    ctrlA.abort();
    await expect(promA).rejects.toMatchObject({ name: "AbortError" });
    expect(senalFetch?.aborted).toBe(false);

    resolverFetch(
      new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { "content-type": "image/webp" },
      }),
    );

    const blobB = await promB;
    expect(blobB).not.toBeNull();
    expect(blobB!.size).toBe(4);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("1b) A cancela y se vuelve a pedir la misma foto en el mismo instante sin esperar", async () => {
    let llamadas = 0;
    const resolvers: Array<(res: Response) => void> = [];

    vi.spyOn(globalThis, "fetch").mockImplementation((_input, init) => {
      llamadas++;
      return new Promise<Response>((resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
        resolvers.push(resolve);
      });
    });

    const cache = new Map<string, Blob>();
    const ctrlA = new AbortController();
    const url = "https://cdn.example.com/foto-1b.webp";

    const promA = descargarFotoBlob(url, null, { cache, signal: ctrlA.signal });
    ctrlA.abort();
    // Se vuelve a pedir inmediatamente en el mismo tick, sin await previo
    const promB = descargarFotoBlob(url, null, { cache });

    await expect(promA).rejects.toMatchObject({ name: "AbortError" });
    expect(llamadas).toBe(2);

    resolvers[1](
      new Response(new Uint8Array([9, 8, 7]), {
        status: 200,
        headers: { "content-type": "image/webp" },
      }),
    );

    const blobB = await promB;
    expect(blobB).not.toBeNull();
    expect(blobB!.size).toBe(3);
  });

  it("1c) Cancelan los dos procesos (A y B) → la descarga compartida se corta", async () => {
    let senalFetch: AbortSignal | undefined;

    vi.spyOn(globalThis, "fetch").mockImplementation((_input, init) => {
      senalFetch = init?.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
      });
    });

    const cache = new Map<string, Blob>();
    const ctrlA = new AbortController();
    const ctrlB = new AbortController();
    const url = "https://cdn.example.com/foto-1c.webp";

    const promA = descargarFotoBlob(url, null, { cache, signal: ctrlA.signal });
    const promB = descargarFotoBlob(url, null, { cache, signal: ctrlB.signal });

    ctrlA.abort();
    await expect(promA).rejects.toMatchObject({ name: "AbortError" });
    expect(senalFetch?.aborted).toBe(false);

    ctrlB.abort();
    await expect(promB).rejects.toMatchObject({ name: "AbortError" });
    expect(senalFetch?.aborted).toBe(true);
  });

  it("1d) Cancelar con el cuerpo de la foto (res.blob()) colgado aborta al instante", async () => {
    let senalFetch: AbortSignal | undefined;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      senalFetch = init?.signal ?? undefined;
      return {
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "image/jpeg" }),
        blob: () => new Promise<Blob>(() => {}),
      } as unknown as Response;
    });

    const cache = new Map<string, Blob>();
    const ctrlA = new AbortController();
    const url = "https://cdn.example.com/foto-1d.jpg";

    const promA = descargarFotoBlob(url, null, { cache, signal: ctrlA.signal, timeoutMs: 10_000 });
    await new Promise((r) => setTimeout(r, 20));

    const t0 = Date.now();
    ctrlA.abort();
    await expect(promA).rejects.toMatchObject({ name: "AbortError" });
    expect(Date.now() - t0).toBeLessThan(200);
    expect(senalFetch?.aborted).toBe(true);
  });

  it("2) Portada (orig) y tarjeta (card) sin _c900 comparten descarga y caché por dirección (1 solo fetch)", async () => {
    const urlsPedidas: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      urlsPedidas.push(String(input));
      return new Response(new Uint8Array([5, 6, 7, 8]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      });
    });

    const cache = new Map<string, Blob>();
    const url = "https://cdn.example.com/sin-c900.jpg";

    // Primero se pide como tarjeta (cardImageExt = null, sin _c900)
    const bCard = await descargarFotoBlob(url, null, { preferirOriginal: false, cache });
    // Luego se pide como portada (preferirOriginal = true)
    const bOrig = await descargarFotoBlob(url, null, { preferirOriginal: true, cache });

    expect(bCard).not.toBeNull();
    expect(bOrig).not.toBeNull();
    expect(urlsPedidas).toHaveLength(1);
  });
});
