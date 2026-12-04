import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { esInterna, getStoreAccessState, type AppConfigState } from "@/lib/access-state";
import { shouldShowSemillaNotice } from "@/lib/semilla-notice";

const INTERNAL_13_SLUGS = [
  "ahorro",
  "aura",
  "grano-miga",
  "aura-botanicals",
  "nova-setup",
  "na",
  "floresta",
  "jackjack",
  "prrrr",
  "prueba-meta-ads",
  "tienda-prueba-norte",
  "zapatillasidezasite",
  "pequeididenzasitet",
];

const NON_INTERNAL_CLIENT_SLUGS = [
  "stocklovecatalogo",
  "hb-one",
  "hb-one-stily",
  "jj-hb-one-stily",
  "invita-ya",
  "invitaya",
  "moda5store",
  "moda-5",
  "artesana-victoria",
  "artesanavictoria",
];

describe("F62 — Tiendas internas (RF-62.1 a RF-62.5 y matriz única)", () => {
  const PAUSA_ON: AppConfigState = {
    pausaActiva: true,
    pausaDesde: "2026-11-20T00:00:00.000Z",
    semillaFin: "2026-12-25",
  };
  const NOW_BEFORE_SUNSET = new Date("2026-12-10T15:00:00.000Z");

  // Matriz canónica de casos (espejo exacto de store_access_state / semilla_sunset_targets en SQL)
  const MATRIX = [
    {
      label: "E1 ahorro (semilla + esInterna=true)",
      store: { id: "s1", slug: "ahorro", plan: "semilla" as const, active: true, esInterna: true, planExpiresAt: null },
      expectedInterna: true,
      expectedAccess: "activa" as const,
      expectedNotice: false,
      expectedInSunset: false,
    },
    {
      label: "E2 zapatillasidezasite (semilla + esInterna=true con pausa_activa)",
      store: { id: "s2", slug: "zapatillasidezasite", plan: "semilla" as const, active: true, esInterna: true, planExpiresAt: null },
      expectedInterna: true,
      expectedAccess: "activa" as const,
      expectedNotice: false,
      expectedInSunset: false,
    },
    {
      label: "prrrr (pro trial vencida + esInterna=true con pausa_activa)",
      store: { id: "s3", slug: "prrrr", plan: "pro" as const, active: true, esInterna: true, planExpiresAt: "2026-11-25T00:00:00.000Z" },
      expectedInterna: true,
      expectedAccess: "activa" as const,
      expectedNotice: false,
      expectedInSunset: false,
    },
    {
      label: "demo (*-demo vencida)",
      store: { id: "s4", slug: "boutique-demo", plan: "pro" as const, active: true, esInterna: false, planExpiresAt: "2026-11-25T00:00:00.000Z" },
      expectedInterna: true,
      expectedAccess: "activa" as const,
      expectedNotice: false,
      expectedInSunset: false,
    },
    {
      label: "auditoría (zz-* vencida)",
      store: { id: "s5", slug: "zz-audit-f62", plan: "pro" as const, active: true, esInterna: false, planExpiresAt: "2026-11-25T00:00:00.000Z" },
      expectedInterna: true,
      expectedAccess: "activa" as const,
      expectedNotice: false,
      expectedInSunset: false,
    },
    {
      label: "ilimitado sin vencimiento (interna)",
      store: { id: "s6", slug: "aura", plan: "ilimitado" as const, active: true, esInterna: false, planExpiresAt: null },
      expectedInterna: true,
      expectedAccess: "activa" as const,
      expectedNotice: false,
      expectedInSunset: false,
    },
    {
      label: "ilimitado CON vencimiento vencida (clienta normal)",
      store: { id: "s7", slug: "clienta-ilim", plan: "ilimitado" as const, active: true, esInterna: false, planExpiresAt: "2026-11-25T00:00:00.000Z" },
      expectedInterna: false,
      expectedAccess: "pausa" as const,
      expectedNotice: true,
      expectedInSunset: true,
    },
    {
      label: "E3 tienda normal Semilla (clienta)",
      store: { id: "s8", slug: "stocklovecatalogo", plan: "semilla" as const, active: true, esInterna: false, planExpiresAt: null },
      expectedInterna: false,
      expectedAccess: "activa" as const,
      expectedNotice: true,
      expectedInSunset: true,
    },
    {
      label: "tienda normal Pro vencida post-pausa_desde (clienta)",
      store: { id: "s9", slug: "hb-one", plan: "pro" as const, active: true, esInterna: false, planExpiresAt: "2026-11-25T00:00:00.000Z" },
      expectedInterna: false,
      expectedAccess: "pausa" as const,
      expectedNotice: true,
      expectedInSunset: true,
    },
  ];

  it.each(MATRIX)("$label", ({ store, expectedInterna, expectedAccess, expectedNotice }) => {
    expect(esInterna(store)).toBe(expectedInterna);
    expect(getStoreAccessState(store, PAUSA_ON, NOW_BEFORE_SUNSET)).toBe(expectedAccess);
    expect(shouldShowSemillaNotice(store, PAUSA_ON, NOW_BEFORE_SUNSET)).toBe(expectedNotice);
  });

  it("E7 Aviso F57.1: las 13 tiendas internas nunca ven el aviso aunque estén en Semilla", () => {
    for (const slug of INTERNAL_13_SLUGS) {
      const st = { slug, plan: "semilla" as const, active: true, esInterna: true, planExpiresAt: null };
      expect(esInterna(st)).toBe(true);
      expect(shouldShowSemillaNotice(st, PAUSA_ON, NOW_BEFORE_SUNSET)).toBe(false);
    }
    for (const slug of NON_INTERNAL_CLIENT_SLUGS) {
      const st = { slug, plan: "semilla" as const, active: true, esInterna: false, planExpiresAt: null };
      expect(esInterna(st)).toBe(false);
      expect(shouldShowSemillaNotice(st, PAUSA_ON, NOW_BEFORE_SUNSET)).toBe(true);
    }
  });

  it("RF-62.1 & RF-62.2 Migración SQL contiene las 13 tiendas, protección en trigger, store_access_state y semilla_sunset_targets sin tocar get_public_store", () => {
    const migPath = path.resolve(process.cwd(), "supabase/migrations/20261204100000_f62_es_interna.sql");
    const sql = fs.readFileSync(migPath, "utf-8");

    expect(sql).toContain("ADD COLUMN IF NOT EXISTS es_interna boolean NOT NULL DEFAULT false");
    for (const slug of INTERNAL_13_SLUGS) {
      expect(sql).toContain(`'${slug}'`);
    }
    for (const slug of NON_INTERNAL_CLIENT_SLUGS) {
      expect(sql).not.toContain(`'${slug}'`);
    }
    expect(sql).toContain("NEW.es_interna := false;");
    expect(sql).toContain("IF NEW.es_interna IS DISTINCT FROM OLD.es_interna THEN");
    expect(sql).toContain("RAISE EXCEPTION 'columna protegida: es_interna'");
    expect(sql).toContain("IF COALESCE(v_store.es_interna, false) IS TRUE THEN");
    expect(sql).toContain("AND COALESCE(s.es_interna, false) = false");
    expect(sql).not.toContain("CREATE OR REPLACE FUNCTION public.get_public_store");
    expect(sql).toContain("ROLLBACK");
  });
});
