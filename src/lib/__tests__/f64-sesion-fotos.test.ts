import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  CLOCK_SKEW_THRESHOLD_MS,
  checkClockSkew,
  evaluateClockSkew,
  getClockSkewMs,
  getClockSkewState,
  resetClockSkewState,
} from "../clock-skew";
import {
  ImageUploadError,
  SAVE_ERROR_MESSAGES,
  classifySaveError,
  isAuthOrJwtError,
  isNetworkError,
} from "../save-errors";

describe("F64 · clock-skew.ts", () => {
  beforeEach(() => {
    resetClockSkewState();
  });

  it("no marca desfase cuando la diferencia es <= 5 min", () => {
    const serverNow = 1_796_590_000_000;
    const clientNow = serverNow - 4 * 60 * 1000;
    const res = evaluateClockSkew(clientNow, serverNow);
    expect(res.checked).toBe(true);
    expect(res.hasSkew).toBe(false);
    expect(res.skewMs).toBe(-4 * 60 * 1000);
  });

  it("marca desfase cuando el reloj está 16 días atrasado (> 5 min)", () => {
    const serverNow = 1_796_590_000_000;
    const clientNow = serverNow - 16 * 24 * 60 * 60 * 1000;
    const res = evaluateClockSkew(clientNow, serverNow, CLOCK_SKEW_THRESHOLD_MS);
    expect(res.checked).toBe(true);
    expect(res.hasSkew).toBe(true);
    expect(res.skewMs).toBe(-16 * 24 * 60 * 60 * 1000);
  });

  it("checkClockSkew actualiza el estado en memoria cuando /api/time responde", async () => {
    const serverNow = Date.now() - 20 * 60 * 1000; // servidor 20 min atrás => reloj local adelantado
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ now: serverNow }),
    } as Response);

    const res = await checkClockSkew(mockFetch as unknown as typeof fetch);
    expect(res.checked).toBe(true);
    expect(res.hasSkew).toBe(true);
    expect(Math.abs(getClockSkewMs())).toBeGreaterThan(5 * 60 * 1000);
    expect(getClockSkewState().hasSkew).toBe(true);
  });

  it("checkClockSkew tolera fallo de /api/time sin lanzar error ni activar aviso", async () => {
    const mockFetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const res = await checkClockSkew(mockFetch as unknown as typeof fetch);
    expect(res.checked).toBe(false);
    expect(res.hasSkew).toBe(false);
  });

  it("checkClockSkew cachea el resultado en memoria durante 60 s salvo force=true", async () => {
    const serverNow = Date.now();
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ now: serverNow }),
    } as Response);

    await checkClockSkew(mockFetch as unknown as typeof fetch);
    await checkClockSkew(mockFetch as unknown as typeof fetch);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    await checkClockSkew(mockFetch as unknown as typeof fetch, CLOCK_SKEW_THRESHOLD_MS, true);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});

describe("F64 · save-errors.ts", () => {
  beforeEach(() => {
    resetClockSkewState();
  });

  it("clasifica 401 / JWT expired como sesión vencida cuando no hay desfase de reloj", () => {
    const res = classifySaveError({ status: 401, message: "JWT expired", code: "PGRST301" });
    expect(res.kind).toBe("session_expired");
    expect(res.message).toBe(SAVE_ERROR_MESSAGES.session_expired);
    expect(res.requiresLogin).toBe(true);
  });

  it("clasifica 400 InvalidJWT de Storage como error de reloj si hay desfase detectado", () => {
    const err = new ImageUploadError({
      statusCode: "400",
      error: "InvalidJWT",
      message: "exp claim timestamp check failed",
    });
    expect(isAuthOrJwtError(err)).toBe(true);
    const res = classifySaveError(err, { hasClockSkew: true });
    expect(res.kind).toBe("clock_skew");
    expect(res.message).toBe(SAVE_ERROR_MESSAGES.clock_skew);
    expect(res.requiresLogin).toBe(true);
  });

  it("clasifica error de red (Failed to fetch / 503 / AbortError) como Sin conexión y no sesión", () => {
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true);
    const res = classifySaveError(new TypeError("Failed to fetch"));
    expect(res.kind).toBe("network");
    expect(res.message).toBe(SAVE_ERROR_MESSAGES.network);
    expect(res.requiresLogin).toBe(false);
  });

  it("clasifica fallo de Storage 400 no-JWT como error de imagen sin texto en inglés", () => {
    const err = new ImageUploadError({ status: 400, message: "Invalid image format" });
    const res = classifySaveError(err);
    expect(res.kind).toBe("image_upload");
    expect(res.message).toBe(SAVE_ERROR_MESSAGES.image_upload);
    expect(res.message).not.toContain("Invalid");
  });

  it("clasifica 413 Payload Too Large como archivo muy pesado", () => {
    const err = new ImageUploadError({ status: 413, message: "Payload too large" });
    const res = classifySaveError(err);
    expect(res.kind).toBe("file_too_large");
    expect(res.message).toBe(SAVE_ERROR_MESSAGES.file_too_large);
  });

  it("nunca expone mensajes técnicos crudos en inglés ante errores desconocidos", () => {
    const res = classifySaveError(new Error("new row violates row-level security policy"));
    expect(res.kind).toBe("unknown");
    expect(res.message).toBe(SAVE_ERROR_MESSAGES.unknown);
  });

  it("no clasifica P0001 'columna protegida' como límite de plan", () => {
    const res = classifySaveError({ code: "P0001", message: "columna protegida: plan" });
    expect(res.kind).toBe("unknown");
    expect(res.message).toBe(SAVE_ERROR_MESSAGES.unknown);
  });

  it("no clasifica 403 ni 'Unauthorized' a secas como sesión vencida", () => {
    expect(isAuthOrJwtError({ status: 403, message: "Forbidden" })).toBe(false);
    expect(isAuthOrJwtError({ message: "Unauthorized" })).toBe(false);
    const res = classifySaveError({ status: 403, message: "Unauthorized" });
    expect(res.kind).toBe("unknown");
    expect(res.requiresLogin).toBe(false);
  });
});
