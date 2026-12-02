import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  buildPublicRpcHeaders,
  buildPublicSelectHeaders,
  publicRpc,
  invokePublicRpcWithRetry,
  publicSelectProducts,
  isLoggedInStoreOwner,
} from "../public-supabase";
import { useCart as useCartDirect } from "../cart-store";
import { useCart as useCartReexported } from "../store";

describe("F59b Paso 2 — public-supabase y cart-store", () => {
  it("envía exactamente las mismas cabeceras PostgREST que supabase-js (incluyendo publishable key)", async () => {
    const fakeKey = "sb_publishable_test_key_123456";
    const captured: { url: string; init?: RequestInit }[] = [];
    const mockFetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      captured.push({ url: String(url), init });
      return new Response(JSON.stringify({ id: "s1", slug: "onfeet", products: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const { data, error } = await publicRpc(
      "get_public_store",
      { store_slug: "onfeet", page_limit: 36, page_offset: 0 },
      { url: "https://example.supabase.co", anonKey: fakeKey, fetchImpl: mockFetch },
    );

    expect(error).toBeNull();
    expect(data).toEqual({ id: "s1", slug: "onfeet", products: [] });
    expect(captured[0].url).toBe("https://example.supabase.co/rest/v1/rpc/get_public_store");
    expect(captured[0].init?.method).toBe("POST");
    expect(captured[0].init?.headers).toEqual(buildPublicRpcHeaders(fakeKey));
    expect((captured[0].init?.headers as Record<string, string>)["apikey"]).toBe(fakeKey);
    expect((captured[0].init?.headers as Record<string, string>)["Authorization"]).toBe(
      `Bearer ${fakeKey}`,
    );
    expect((captured[0].init?.headers as Record<string, string>)["Content-Profile"]).toBe("public");
  });

  it("maneja respuestas 204 No Content (ej. increment_views / increment_whatsapp_clicks) sin error", async () => {
    const mockFetch = vi.fn(async () => new Response(null, { status: 204 })) as unknown as typeof fetch;

    const { data, error } = await publicRpc(
      "increment_views",
      { store_id_param: "store-1" },
      { url: "https://example.supabase.co", anonKey: "sb_publishable_x", fetchImpl: mockFetch },
    );

    expect(error).toBeNull();
    expect(data).toBeNull();
  });

  it("reintenta en HTTP 503 y error de red, pero NUNCA reintenta en HTTP 400/401", async () => {
    let calls503 = 0;
    const fetch503ThenOk = vi.fn(async () => {
      calls503++;
      if (calls503 === 1) {
        return new Response(JSON.stringify({ message: "Service Unavailable" }), { status: 503 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;

    const okRes = await invokePublicRpcWithRetry(
      "get_public_store",
      { store_slug: "onfeet" },
      {
        url: "https://example.supabase.co",
        anonKey: "sb_publishable_x",
        fetchImpl: fetch503ThenOk,
        delays: [1, 1],
      },
    );
    expect(okRes.error).toBeNull();
    expect(okRes.data).toEqual({ ok: true });
    expect(calls503).toBe(2);

    let calls401 = 0;
    const fetch401 = vi.fn(async () => {
      calls401++;
      return new Response(JSON.stringify({ message: "Invalid API key" }), { status: 401 });
    }) as unknown as typeof fetch;

    const errRes = await invokePublicRpcWithRetry(
      "get_public_store",
      { store_slug: "onfeet" },
      {
        url: "https://example.supabase.co",
        anonKey: "bad",
        fetchImpl: fetch401,
        delays: [1, 1],
      },
    );
    expect(errRes.data).toBeNull();
    expect(errRes.error?.status).toBe(401);
    expect(calls401).toBe(1);
  });

  it("publicSelectProducts arma querystring y cabeceras GET correctas", async () => {
    const fakeKey = "sb_publishable_abc";
    const captured: { url: string; init?: RequestInit }[] = [];
    const mockFetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      captured.push({ url: String(url), init });
      return new Response(JSON.stringify([{ id: "p1", image: "https://cdn/p1.webp" }]), {
        status: 200,
      });
    }) as unknown as typeof fetch;

    const { data, error } = await publicSelectProducts(
      { select: "id,image", id: "eq.p1", visible: "eq.true", limit: "1" },
      { url: "https://example.supabase.co", anonKey: fakeKey, fetchImpl: mockFetch },
    );

    expect(error).toBeNull();
    expect(data).toEqual([{ id: "p1", image: "https://cdn/p1.webp" }]);
    expect(captured[0].init?.method).toBe("GET");
    expect(captured[0].init?.headers).toEqual(buildPublicSelectHeaders(fakeKey));
    expect(captured[0].url).toContain("/rest/v1/products?");
    expect(captured[0].url).toContain("select=id%2Cimage");
  });

  it("useCart existe en una sola instancia compartida entre cart-store.ts y store.ts y mantiene clave dizi-carts-v1", async () => {
    expect(useCartDirect).toBe(useCartReexported);

    const cartStoreSrc = fs.readFileSync(path.resolve(__dirname, "../cart-store.ts"), "utf8");
    expect(cartStoreSrc).toContain('{ name: "dizi-carts-v1" }');
    expect(cartStoreSrc).not.toContain("./supabase");
    expect(cartStoreSrc).not.toContain("./store");

    const storeId = "store-master-compat";
    useCartDirect.getState().clear(storeId);
    useCartDirect.getState().add(storeId, "prod-1", { id: "var-m", name: "Talla M", price: 99 });
    expect(useCartReexported.getState().carts[storeId]).toHaveLength(1);
    expect(useCartReexported.getState().carts[storeId][0].qty).toBe(1);

    useCartReexported.getState().setQty(storeId, "prod-1", 3, "var-m");
    expect(useCartDirect.getState().carts[storeId][0].qty).toBe(3);

    useCartDirect.getState().clear(storeId);
    expect(useCartReexported.getState().carts[storeId]).toEqual([]);
  });

  it("isLoggedInStoreOwner detecta dueño en localStorage sin importar store.ts", () => {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(
        "dizi-catalogos-v2",
        JSON.stringify({ state: { stores: [{ id: "store-owner-1" }] }, version: 0 }),
      );
      expect(isLoggedInStoreOwner("store-owner-1")).toBe(true);
      expect(isLoggedInStoreOwner("other-store")).toBe(false);
      window.localStorage.removeItem("dizi-catalogos-v2");
    }
  });
});
