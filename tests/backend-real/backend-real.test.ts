import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Client as PgClient } from "pg";

const API_URL = process.env.SUPABASE_LOCAL_URL || "http://127.0.0.1:54321";
const ANON_KEY = process.env.SUPABASE_LOCAL_ANON_KEY || "";
const SERVICE_ROLE_KEY = process.env.SUPABASE_LOCAL_SERVICE_ROLE_KEY || "";
const DB_URL =
  process.env.SUPABASE_LOCAL_DB_URL ||
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

// Consulta exacta de src/lib/store.ts:709
const PANEL_STORES_SELECT =
  "*, categories!categories_store_id_fkey(*), products!products_store_id_fkey(*)";

describe("Nivel 1 — Contrato contra Supabase local real (PostgREST + Auth + RPCs + RLS)", () => {
  let pg: PgClient;
  let anonClient: SupabaseClient;
  let adminClient: SupabaseClient;
  let ownerAClient: SupabaseClient;
  let ownerBClient: SupabaseClient;
  let ownerAId = "";
  let ownerBId = "";
  let ownerAToken = "";

  const emailA = "zz-ci-owner-a@testdizi.com";
  const emailB = "zz-ci-owner-b@testdizi.com";
  const pass = "ZzCiPass2026!Secure";

  beforeAll(async () => {
    if (!ANON_KEY || !SERVICE_ROLE_KEY) {
      throw new Error(
        "Faltan SUPABASE_LOCAL_ANON_KEY o SUPABASE_LOCAL_SERVICE_ROLE_KEY. Ejecuta `supabase start` y exporta las variables de `supabase status -o env`.",
      );
    }

    pg = new PgClient({ connectionString: DB_URL });
    await pg.connect();

    anonClient = createClient(API_URL, ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    adminClient = createClient(API_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Crear o reutilizar usuarios de prueba en GoTrue local
    const ensureUser = async (email: string): Promise<string> => {
      const { data: created, error: createErr } =
        await adminClient.auth.admin.createUser({
          email,
          password: pass,
          email_confirm: true,
        });
      if (!createErr && created.user) {
        return created.user.id;
      }
      const { data: listed, error: listErr } =
        await adminClient.auth.admin.listUsers();
      if (listErr) throw listErr;
      const found = listed.users.find((u) => u.email === email);
      if (!found) throw createErr ?? new Error(`No se pudo crear ${email}`);
      return found.id;
    };

    ownerAId = await ensureUser(emailA);
    ownerBId = await ensureUser(emailB);

    // Asociar tiendas sembradas zz-ci-* a sus dueños reales
    await pg.query("UPDATE public.stores SET owner_id = $1 WHERE id = 's_zz_ci_a'", [
      ownerAId,
    ]);
    await pg.query("UPDATE public.stores SET owner_id = $1 WHERE id = 's_zz_ci_b'", [
      ownerBId,
    ]);

    // Limpiar eventos previos de esta corrida para determinismo
    await pg.query("DELETE FROM public.store_events WHERE store_id = 's_zz_ci_a'");
    await pg.query("DELETE FROM public.store_metrics_daily WHERE store_id = 's_zz_ci_a'");
    await pg.query("DELETE FROM public.store_source_daily WHERE store_id = 's_zz_ci_a'");
    await pg.query("DELETE FROM public.store_search_daily WHERE store_id = 's_zz_ci_a'");
    await pg.query("DELETE FROM public.orders WHERE store_id = 's_zz_ci_a'");

    ownerAClient = createClient(API_URL, ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signInA = await ownerAClient.auth.signInWithPassword({
      email: emailA,
      password: pass,
    });
    if (signInA.error || !signInA.data.session) {
      throw signInA.error ?? new Error("No se pudo iniciar sesión con Owner A");
    }
    ownerAToken = signInA.data.session.access_token;

    ownerBClient = createClient(API_URL, ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signInB = await ownerBClient.auth.signInWithPassword({
      email: emailB,
      password: pass,
    });
    if (signInB.error || !signInB.data.session) {
      throw signInB.error ?? new Error("No se pudo iniciar sesión con Owner B");
    }
  });

  afterAll(async () => {
    if (pg) {
      await pg.end();
    }
  });

  it("1. PostgREST: consulta exacta del panel (stores + categories + products) devuelve 200 y productos", async () => {
    const url =
      `${API_URL}/rest/v1/stores?select=${encodeURIComponent(PANEL_STORES_SELECT)}` +
      `&owner_id=eq.${encodeURIComponent(ownerAId)}`;

    const res = await fetch(url, {
      headers: {
        apikey: ANON_KEY,
        Authorization: `Bearer ${ownerAToken}`,
        Accept: "application/json",
      },
    });

    const body = await res.json();
    expect(res.status, `Respuesta PostgREST: ${JSON.stringify(body)}`).toBe(200);
    expect(Array.isArray(body)).toBe(true);
    expect(body).toHaveLength(1);
    expect(body[0].id).toBe("s_zz_ci_a");
    expect(body[0].categories).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "cat_zz_ci_a1", name: "Novedades CI" }),
      ]),
    );
    expect(body[0].products).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "prod_zz_ci_a1", name: "Polo CI Prueba" }),
      ]),
    );
  });

  it("2. get_public_store devuelve la tienda pública zz-ci-tienda-a con sus productos", async () => {
    const { data, error } = await anonClient.rpc("get_public_store", {
      store_slug: "zz-ci-tienda-a",
    });

    expect(error).toBeNull();
    expect(data).toBeTruthy();
    expect(data.slug).toBe("zz-ci-tienda-a");
    expect(Array.isArray(data.products)).toBe(true);
    expect(data.products.length).toBeGreaterThanOrEqual(1);
    expect(data.products[0]).toMatchObject({
      id: "prod_zz_ci_a1",
      name: "Polo CI Prueba",
    });
  });

  it("3. record_store_event suma una vez, repetida no suma, y anon no puede leer store_events", async () => {
    const sessionHash = "zz_ci_session_hash_000001";

    const first = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "store_view",
      p_session_hash: sessionHash,
    });
    expect(first.error).toBeNull();

    // Segunda llamada idéntica dentro de la ventana de 30 min -> debe deduplicarse
    const second = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "store_view",
      p_session_hash: sessionHash,
    });
    expect(second.error).toBeNull();

    const evCount = await pg.query(
      "SELECT count(*)::int AS c FROM public.store_events WHERE store_id = 's_zz_ci_a' AND session_hash = $1",
      [sessionHash],
    );
    expect(evCount.rows[0].c).toBe(1);

    const daily = await pg.query(
      "SELECT COALESCE(SUM(store_views), 0)::int AS views FROM public.store_metrics_daily WHERE store_id = 's_zz_ci_a'",
    );
    expect(daily.rows[0].views).toBe(1);

    // anon NO debe poder leer store_events
    const anonRead = await anonClient
      .from("store_events")
      .select("id")
      .eq("store_id", "s_zz_ci_a");
    expect(
      anonRead.error !== null || (anonRead.data && anonRead.data.length === 0),
    ).toBe(true);
    expect(anonRead.error?.code).toBe("42501");
  });

  it("4. create_public_order crea pedido válido y rechaza variante borrada con error 22023 en español", async () => {
    const okOrder = await anonClient.rpc("create_public_order", {
      p_store_id: "s_zz_ci_a",
      p_items: [
        {
          product_id: "prod_zz_ci_a1",
          variation_id: "var_zz_ci_m",
          qty: 2,
        },
      ],
    });
    expect(okOrder.error).toBeNull();
    expect(okOrder.data).toBeTruthy();
    expect(typeof okOrder.data.code).toBe("string");
    expect(okOrder.data.code.length).toBeGreaterThanOrEqual(4);

    // Variante inexistente/borrada -> debe fallar con SQLSTATE 22023 y mensaje en español
    const badOrder = await anonClient.rpc("create_public_order", {
      p_store_id: "s_zz_ci_a",
      p_items: [
        {
          product_id: "prod_zz_ci_a1",
          variation_id: "var_borrada_inexistente",
          qty: 1,
        },
      ],
    });
    expect(badOrder.error).not.toBeNull();
    expect(badOrder.error?.code).toBe("22023");
    expect(badOrder.error?.message).toContain("ya no está disponible");
  });

  it("5. RLS: Dueño A no puede leer ni editar la tienda privada de Dueño B", async () => {
    // Verificar que Dueño B sí lee su tienda privada
    const bRead = await ownerBClient
      .from("stores")
      .select("id, name")
      .eq("id", "s_zz_ci_b");
    expect(bRead.error).toBeNull();
    expect(bRead.data).toHaveLength(1);

    // Dueño A intenta leer la tienda privada de B -> 0 filas
    const aReadB = await ownerAClient
      .from("stores")
      .select("id, name")
      .eq("id", "s_zz_ci_b");
    expect(aReadB.error).toBeNull();
    expect(aReadB.data).toEqual([]);

    // Dueño A intenta editar el nombre de la tienda de B -> 0 filas afectadas
    await ownerAClient
      .from("stores")
      .update({ name: "HACKEADA POR A" })
      .eq("id", "s_zz_ci_b");

    const checkB = await pg.query(
      "SELECT name FROM public.stores WHERE id = 's_zz_ci_b'",
    );
    expect(checkB.rows[0].name).toBe("ZZ CI Tienda B Privada");
  });

  it("6. Regla anti-ambigüedad PostgREST: ninguna tabla tiene FK a stores y a products/categories dentro de su PK", async () => {
    const res = await pg.query(`
      WITH pk_cols AS (
        SELECT c.conrelid, unnest(c.conkey) AS attnum
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public' AND c.contype = 'p'
      ),
      fk_in_pk AS (
        SELECT
          c.conrelid::regclass::text AS table_name,
          c.confrelid::regclass::text AS ref_table
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND c.contype = 'f'
          AND EXISTS (
            SELECT 1
            FROM unnest(c.conkey) AS k(attnum)
            JOIN pk_cols p ON p.conrelid = c.conrelid AND p.attnum = k.attnum
          )
      )
      SELECT table_name, array_agg(DISTINCT ref_table ORDER BY ref_table) AS referenced_tables
      FROM fk_in_pk
      GROUP BY table_name
      HAVING 'stores' = ANY(array_agg(DISTINCT ref_table))
         AND (
           'products' = ANY(array_agg(DISTINCT ref_table))
           OR 'categories' = ANY(array_agg(DISTINCT ref_table))
         );
    `);

    expect(
      res.rows,
      `Tablas puente ambiguas detectadas para PostgREST: ${JSON.stringify(res.rows)}`,
    ).toEqual([]);
  });

  it("7. F66 PR 1b: fuente (whitelist -> otro), entry, bio_view, store_source_daily y RLS", async () => {
    const bioSession = "zz_ci_pr1b_bio_000001";

    // bio_view con fuente fuera de lista -> debe guardarse como 'otro' y entry='bio'
    const bioRes1 = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "bio_view",
      p_session_hash: bioSession,
      p_source: "red_inventada_999",
      p_device: "celular",
      p_entry: "bio",
    });
    expect(bioRes1.error).toBeNull();

    // Repetir bio_view en < 30 min -> debe deduplicarse
    const bioRes2 = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "bio_view",
      p_session_hash: bioSession,
      p_source: "red_inventada_999",
      p_device: "celular",
      p_entry: "bio",
    });
    expect(bioRes2.error).toBeNull();

    // Misma sesión pasa al catálogo -> store_view + whatsapp_click con entry='bio'
    const svRes = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "store_view",
      p_session_hash: bioSession,
      p_source: "red_inventada_999",
      p_device: "celular",
      p_entry: "bio",
    });
    expect(svRes.error).toBeNull();

    const waRes = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "whatsapp_click",
      p_session_hash: bioSession,
      p_source: "red_inventada_999",
      p_device: "celular",
      p_entry: "bio",
    });
    expect(waRes.error).toBeNull();

    // Dueño A lee su store_source_daily por PostgREST (RLS)
    const ownerASource = await ownerAClient
      .from("store_source_daily")
      .select("source, device, entry, visits, bio_views, whatsapp_clicks")
      .eq("store_id", "s_zz_ci_a")
      .eq("source", "otro")
      .eq("entry", "bio");
    expect(ownerASource.error).toBeNull();
    expect(ownerASource.data).toEqual([
      {
        source: "otro",
        device: "celular",
        entry: "bio",
        visits: 1,
        bio_views: 1,
        whatsapp_clicks: 1,
      },
    ]);

    // Dueño B no puede ver store_source_daily de A; anon recibe 42501
    const ownerBSource = await ownerBClient
      .from("store_source_daily")
      .select("source")
      .eq("store_id", "s_zz_ci_a");
    expect(ownerBSource.error).toBeNull();
    expect(ownerBSource.data).toEqual([]);

    const anonSource = await anonClient
      .from("store_source_daily")
      .select("source")
      .eq("store_id", "s_zz_ci_a");
    expect(anonSource.error?.code).toBe("42501");
  });

  it("8. F66 PR 1b: búsquedas normalizadas, zero_results, dedup 30 min y RLS en store_search_daily", async () => {
    const s1 = "zz_ci_pr1b_srch_00001";
    const s2 = "zz_ci_pr1b_srch_00002";

    const r1 = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "search",
      p_session_hash: s1,
      p_source: "instagram",
      p_device: "celular",
      p_entry: "catalogo",
      p_term: "  Zapatillas!! Niño-Águila #2026  ",
      p_zero_results: true,
    });
    expect(r1.error).toBeNull();

    // Repetición del mismo término en misma sesión -> deduplicado
    const r2 = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "search",
      p_session_hash: s1,
      p_source: "instagram",
      p_device: "celular",
      p_entry: "catalogo",
      p_term: "zapatillas nino aguila 2026",
      p_zero_results: true,
    });
    expect(r2.error).toBeNull();

    // Segunda sesión con mismo término y resultados > 0 -> suma searches=2, zero_results=1
    const r3 = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "search",
      p_session_hash: s2,
      p_source: "google",
      p_device: "pc",
      p_entry: "catalogo",
      p_term: "zapatillas nino aguila 2026",
      p_zero_results: false,
    });
    expect(r3.error).toBeNull();

    const ownerASearch = await ownerAClient
      .from("store_search_daily")
      .select("term, searches, zero_results")
      .eq("store_id", "s_zz_ci_a")
      .eq("term", "zapatillas nino aguila 2026");
    expect(ownerASearch.error).toBeNull();
    expect(ownerASearch.data).toEqual([
      { term: "zapatillas nino aguila 2026", searches: 2, zero_results: 1 },
    ]);

    const ownerBSearch = await ownerBClient
      .from("store_search_daily")
      .select("term")
      .eq("store_id", "s_zz_ci_a");
    expect(ownerBSearch.error).toBeNull();
    expect(ownerBSearch.data).toEqual([]);

    const anonSearch = await anonClient
      .from("store_search_daily")
      .select("term")
      .eq("store_id", "s_zz_ci_a");
    expect(anonSearch.error?.code).toBe("42501");
  });

  it("9. F66 PR 1b: order_sent suma valor válido, ignora valores negativos/enormes y deduplica en 60s", async () => {
    const o1 = "zz_ci_pr1b_ord_000001";
    const o2 = "zz_ci_pr1b_ord_000002";
    const o3 = "zz_ci_pr1b_ord_000003";

    const ok1 = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "order_sent",
      p_session_hash: o1,
      p_source: "tiktok",
      p_device: "celular",
      p_entry: "catalogo",
      p_items: 3,
      p_value: 149.9,
    });
    expect(ok1.error).toBeNull();

    // Repetición en < 60 s de la misma sesión -> deduplicado
    const dup1 = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "order_sent",
      p_session_hash: o1,
      p_source: "tiktok",
      p_device: "celular",
      p_entry: "catalogo",
      p_items: 3,
      p_value: 149.9,
    });
    expect(dup1.error).toBeNull();

    // Valor negativo -> se ignora el valor (orders_sent +1, orders_value +0)
    const neg = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "order_sent",
      p_session_hash: o2,
      p_source: "tiktok",
      p_device: "celular",
      p_entry: "catalogo",
      p_items: 1,
      p_value: -50,
    });
    expect(neg.error).toBeNull();

    // Valor enorme (> 100000) -> se ignora el valor (orders_sent +1, orders_value +0)
    const huge = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "order_sent",
      p_session_hash: o3,
      p_source: "tiktok",
      p_device: "celular",
      p_entry: "catalogo",
      p_items: 1,
      p_value: 999999,
    });
    expect(huge.error).toBeNull();

    const daily = await pg.query(
      "SELECT orders_sent, orders_items, orders_value::numeric::float8 AS orders_value FROM public.store_metrics_daily WHERE store_id = 's_zz_ci_a'",
    );
    expect(daily.rows[0].orders_sent).toBe(3);
    expect(daily.rows[0].orders_items).toBe(5);
    expect(daily.rows[0].orders_value).toBeCloseTo(149.9, 2);

    // p_items fuera de rango (> 1000 o negativo) se ignora como 0
    const badItems = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "order_sent",
      p_session_hash: "zz_ci_pr1b_ord_000004",
      p_items: 5000,
      p_value: 20,
    });
    expect(badItems.error).toBeNull();
    const dailyAfter = await pg.query(
      "SELECT orders_sent, orders_items, orders_value::numeric::float8 AS orders_value FROM public.store_metrics_daily WHERE store_id = 's_zz_ci_a'",
    );
    expect(dailyAfter.rows[0].orders_sent).toBe(4);
    expect(dailyAfter.rows[0].orders_items).toBe(5);
    expect(dailyAfter.rows[0].orders_value).toBeCloseTo(169.9, 2);
  });

  it("10. F66 PR 1b: evento sin device ni source suma igual en store_source_daily como (directo, otro, catalogo)", async () => {
    const noMetaSession = "zz_ci_pr1b_nometa_001";

    const svNoMeta = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "store_view",
      p_session_hash: noMetaSession,
    });
    expect(svNoMeta.error).toBeNull();

    const waNoMeta = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "whatsapp_click",
      p_session_hash: noMetaSession,
    });
    expect(waNoMeta.error).toBeNull();

    const row = await ownerAClient
      .from("store_source_daily")
      .select("source, device, entry, visits, bio_views, whatsapp_clicks")
      .eq("store_id", "s_zz_ci_a")
      .eq("source", "directo")
      .eq("device", "otro")
      .eq("entry", "catalogo");

    expect(row.error).toBeNull();
    expect(row.data).toHaveLength(1);
    // Incluye también el store_view del test #3 (llamada legacy sin source/device)
    expect(row.data![0].visits).toBeGreaterThanOrEqual(2);
    expect(row.data![0].whatsapp_clicks).toBeGreaterThanOrEqual(1);
  });

  it("11. F66 PR 1b: cleanup_old_store_metrics purga store_source_daily y store_search_daily > 13 meses", async () => {
    await pg.query(`
      INSERT INTO public.store_source_daily (store_id, metric_date, source, device, entry, visits, bio_views, whatsapp_clicks)
      VALUES ('s_zz_ci_a', CURRENT_DATE - INTERVAL '14 months', 'google', 'pc', 'catalogo', 5, 0, 1)
      ON CONFLICT DO NOTHING;
    `);
    await pg.query(`
      INSERT INTO public.store_search_daily (store_id, metric_date, term, searches, zero_results)
      VALUES ('s_zz_ci_a', CURRENT_DATE - INTERVAL '14 months', 'termino viejo ci', 2, 1)
      ON CONFLICT DO NOTHING;
    `);

    const { data, error } = await adminClient.rpc("cleanup_old_store_metrics");
    expect(error).toBeNull();
    expect(data.deleted_source_daily).toBeGreaterThanOrEqual(1);
    expect(data.deleted_search_daily).toBeGreaterThanOrEqual(1);
  });

  it("12. F66 PR 2: aislamiento RLS en las 4 tablas diarias (Owner A lee lo suyo, Owner B recibe [], anon bloqueado)", async () => {
    // Asegurar al menos una fila de cada tabla diaria en s_zz_ci_a
    const rView = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "product_view",
      p_session_hash: "zz_ci_pr2_rls_000001",
      p_product_id: "prod_zz_ci_a1",
      p_source: "instagram",
      p_device: "celular",
      p_entry: "catalogo",
    });
    expect(rView.error).toBeNull();

    const rSearch = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "search",
      p_session_hash: "zz_ci_pr2_rls_000001",
      p_term: "termino rls pr2",
      p_zero_results: true,
    });
    expect(rSearch.error).toBeNull();

    const tables = [
      "store_metrics_daily",
      "store_product_metrics_daily",
      "store_source_daily",
      "store_search_daily",
    ] as const;

    for (const table of tables) {
      const ownerARes = await ownerAClient
        .from(table)
        .select("*")
        .eq("store_id", "s_zz_ci_a");
      expect(ownerARes.error, `${table} Owner A`).toBeNull();
      expect(ownerARes.data!.length, `${table} Owner A rows`).toBeGreaterThanOrEqual(1);

      const ownerBRes = await ownerBClient
        .from(table)
        .select("*")
        .eq("store_id", "s_zz_ci_a");
      expect(ownerBRes.error, `${table} Owner B`).toBeNull();
      expect(ownerBRes.data, `${table} Owner B no debe ver datos de A`).toEqual([]);

      const anonRes = await anonClient
        .from(table)
        .select("*")
        .eq("store_id", "s_zz_ci_a");
      expect(anonRes.error, `${table} anon debe estar bloqueado`).toBeTruthy();
    }
  });

  it("13. F66 PR 3: record_store_event con p_source='qr' guarda 'qr' en store_events y store_source_daily", async () => {
    const qrSession = "zz_ci_pr3_qr_000001";
    const beforeDaily = await pg.query(
      "SELECT COALESCE(SUM(visits), 0)::int AS visits FROM public.store_source_daily WHERE store_id = 's_zz_ci_a' AND source = 'qr'",
    );

    const qrRes = await anonClient.rpc("record_store_event", {
      p_store_id: "s_zz_ci_a",
      p_event_type: "store_view",
      p_session_hash: qrSession,
      p_source: "qr",
      p_device: "celular",
      p_entry: "catalogo",
    });
    expect(qrRes.error).toBeNull();

    const evRow = await pg.query(
      "SELECT source, device, entry FROM public.store_events WHERE store_id = 's_zz_ci_a' AND session_hash = $1",
      [qrSession],
    );
    expect(evRow.rows).toHaveLength(1);
    expect(evRow.rows[0]).toEqual({
      source: "qr",
      device: "celular",
      entry: "catalogo",
    });

    const dailyOwner = await ownerAClient
      .from("store_source_daily")
      .select("source, device, entry, visits")
      .eq("store_id", "s_zz_ci_a")
      .eq("source", "qr");
    expect(dailyOwner.error).toBeNull();
    expect(dailyOwner.data!.length).toBeGreaterThanOrEqual(1);

    const afterDaily = await pg.query(
      "SELECT COALESCE(SUM(visits), 0)::int AS visits FROM public.store_source_daily WHERE store_id = 's_zz_ci_a' AND source = 'qr'",
    );
    expect(afterDaily.rows[0].visits).toBe(beforeDaily.rows[0].visits + 1);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // F76 · Cambiar el link de la tienda sin perder clientes
  // ───────────────────────────────────────────────────────────────────────────

  it("14. F76 E5/E6/E7/E11: historial de enlaces, reserva a otros, volver sin bucle, cadena A→B→C y mayúsculas", async () => {
    const storeId = "s_zz_ci_f76_chain";
    const catId = "cat_zz_ci_f76_chain";
    await pg.query("DELETE FROM public.stores WHERE id = $1", [storeId]);
    await pg.query(
      `INSERT INTO public.stores (id, slug, name, phone, country_code, country_iso, plan, owner_id, model, active, is_published)
       VALUES ($1, 'zz-f76-a', 'Tienda F76 Cadena', '51999111222', '51', 'PE', 'pro', $2, 'grid', true, true)`,
      [storeId, ownerAId],
    );
    await pg.query(
      `INSERT INTO public.categories (id, store_id, name) VALUES ($1, $2, 'General')`,
      [catId, storeId],
    );

    try {
      // A → B
      const updAB = await ownerAClient
        .from("stores")
        .update({ slug: "zz-f76-b" })
        .eq("id", storeId);
      expect(updAB.error).toBeNull();

      // E5: Otra tienda (registro / Owner B) no puede tomar 'zz-f76-a'
      const availReg = await anonClient.rpc("check_slug_available", { p_slug: "zz-f76-a" });
      expect(availReg.error).toBeNull();
      expect(availReg.data).toBe(false);

      const availOther = await ownerBClient.rpc("check_store_slug_available", {
        p_store_id: "s_zz_ci_b",
        p_slug: "zz-f76-a",
      });
      expect(availOther.error).toBeNull();
      expect(availOther.data).toBe(false);

      const stealUpd = await ownerBClient
        .from("stores")
        .update({ slug: "zz-f76-a" })
        .eq("id", "s_zz_ci_b");
      expect(stealUpd.error).toBeTruthy();
      expect(stealUpd.error?.code).toBe("23505");
      expect(stealUpd.error?.message).toContain("slug_reservado");

      // E11: Mayúsculas en enlace anterior
      const availUpper = await anonClient.rpc("check_slug_available", { p_slug: "ZZ-F76-A" });
      expect(availUpper.data).toBe(false);
      const resolveUpper = await anonClient.rpc("resolve_store_slug", { p_slug: "ZZ-F76-A" });
      expect(resolveUpper.error).toBeNull();
      expect(resolveUpper.data).toBe("zz-f76-b");

      // E7: B → C: A y B abren C
      const updBC = await ownerAClient
        .from("stores")
        .update({ slug: "zz-f76-c" })
        .eq("id", storeId);
      expect(updBC.error).toBeNull();

      const resA = await anonClient.rpc("resolve_store_slug", { p_slug: "zz-f76-a" });
      const resB = await anonClient.rpc("resolve_store_slug", { p_slug: "zz-f76-b" });
      expect(resA.data).toBe("zz-f76-c");
      expect(resB.data).toBe("zz-f76-c");

      // E6: Dueña vuelve a 'zz-f76-a' → permitido, sin bucle
      const availSelf = await ownerAClient.rpc("check_store_slug_available", {
        p_store_id: storeId,
        p_slug: "zz-f76-a",
      });
      expect(availSelf.error).toBeNull();
      expect(availSelf.data).toBe(true);

      const updCA = await ownerAClient
        .from("stores")
        .update({ slug: "zz-f76-a" })
        .eq("id", storeId);
      expect(updCA.error).toBeNull();

      const resAAfter = await anonClient.rpc("resolve_store_slug", { p_slug: "zz-f76-a" });
      const resCAfter = await anonClient.rpc("resolve_store_slug", { p_slug: "zz-f76-c" });
      expect(resAAfter.data).toBeNull();
      expect(resCAfter.data).toBe("zz-f76-a");
    } finally {
      await pg.query("DELETE FROM public.stores WHERE id = $1", [storeId]);
    }
  });

  it("15. F76 E9: tienda en pausa sigue resolviendo enlace anterior hacia su slug actual", async () => {
    const storeId = "s_zz_ci_f76_pausa";
    await pg.query("DELETE FROM public.stores WHERE id = $1", [storeId]);
    await pg.query(
      `INSERT INTO public.stores (id, slug, name, phone, country_code, country_iso, plan, subscription_status, plan_expires_at, owner_id, model, active, is_published)
       VALUES ($1, 'zz-f76-pausa-v', 'Tienda Pausa F76', '51999111223', '51', 'PE', 'pro', 'trial', now() - interval '20 days', $2, 'grid', true, true)`,
      [storeId, ownerAId],
    );

    try {
      const upd = await ownerAClient
        .from("stores")
        .update({ slug: "zz-f76-pausa-n" })
        .eq("id", storeId);
      expect(upd.error).toBeNull();

      const resolved = await anonClient.rpc("resolve_store_slug", { p_slug: "zz-f76-pausa-v" });
      expect(resolved.error).toBeNull();
      expect(resolved.data).toBe("zz-f76-pausa-n");
    } finally {
      await pg.query("DELETE FROM public.stores WHERE id = $1", [storeId]);
    }
  });

  it("16. F76 permisos, cascada (RF-76.6), freno de 3 cambios/24h y enlace de 2 letras", async () => {
    const storeId = "s_zz_ci_f76_lim";
    await pg.query("DELETE FROM public.stores WHERE id = $1", [storeId]);
    // Insertar directo con slug de 2 letras simulando tienda preexistente en producción
    await pg.query("ALTER TABLE public.stores DISABLE TRIGGER trg_store_slug_change");
    try {
      await pg.query(
        `INSERT INTO public.stores (id, slug, name, phone, country_code, country_iso, plan, owner_id, model, active, is_published)
         VALUES ($1, 'na', 'Tienda 2 Letras', '51999111224', '51', 'PE', 'pro', $2, 'grid', true, true)`,
        [storeId, ownerAId],
      );
    } finally {
      await pg.query("ALTER TABLE public.stores ENABLE TRIGGER trg_store_slug_change");
    }

    try {
      // Permisos: ni anon ni authenticated pueden leer/escribir store_slug_history directamente
      const anonSel = await anonClient.from("store_slug_history").select("*");
      expect(anonSel.error).toBeTruthy();
      const ownerSel = await ownerAClient.from("store_slug_history").select("*");
      expect(ownerSel.error).toBeTruthy();

      // Cambio 1 (desde enlace de 2 letras 'na' -> 'zz-f76-c1') debe funcionar sin error de CHECK
      const c1 = await ownerAClient.from("stores").update({ slug: "zz-f76-c1" }).eq("id", storeId);
      expect(c1.error).toBeNull();
      const res2 = await anonClient.rpc("resolve_store_slug", { p_slug: "na" });
      expect(res2.data).toBe("zz-f76-c1");

      // Cambios 2 y 3 permitidos
      const c2 = await ownerAClient.from("stores").update({ slug: "zz-f76-c2" }).eq("id", storeId);
      expect(c2.error).toBeNull();
      const c3 = await ownerAClient.from("stores").update({ slug: "zz-f76-c3" }).eq("id", storeId);
      expect(c3.error).toBeNull();

      // Cambio 4 en 24h bloqueado por slug_demasiados_cambios
      const c4 = await ownerAClient.from("stores").update({ slug: "zz-f76-c4" }).eq("id", storeId);
      expect(c4.error).toBeTruthy();
      expect(c4.error?.code).toBe("P0001");
      expect(c4.error?.message).toContain("slug_demasiados_cambios");

      // Cascada: al borrar la tienda se borran sus filas en store_slug_history
      await pg.query("DELETE FROM public.stores WHERE id = $1", [storeId]);
      const histAfter = await pg.query(
        "SELECT count(*)::int AS cnt FROM public.store_slug_history WHERE store_id = $1",
        [storeId],
      );
      expect(histAfter.rows[0].cnt).toBe(0);
    } finally {
      await pg.query("DELETE FROM public.stores WHERE id = $1", [storeId]);
    }
  });

  it("17. F76 concurrencia (dos tiendas a la vez), liberar URL desde super y premio de referido tras cambio", async () => {
    const superEmail = "zz-ci-super-f76@testdizi.com";
    let superId = "";
    const { data: createdSuper, error: createSuperErr } =
      await adminClient.auth.admin.createUser({
        email: superEmail,
        password: pass,
        email_confirm: true,
        app_metadata: { role: "super_admin" },
      });
    if (!createSuperErr && createdSuper.user) {
      superId = createdSuper.user.id;
    } else {
      const { data: listed } = await adminClient.auth.admin.listUsers();
      const found = listed?.users.find((u) => u.email === superEmail);
      if (!found) throw createSuperErr ?? new Error("No se pudo crear super_admin CI");
      superId = found.id;
      await adminClient.auth.admin.updateUserById(superId, {
        app_metadata: { role: "super_admin" },
      });
    }

    const superClient = createClient(API_URL, ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signInSuper = await superClient.auth.signInWithPassword({
      email: superEmail,
      password: pass,
    });
    expect(signInSuper.error).toBeNull();

    const sRace1 = "s_zz_ci_f76_r1";
    const sRace2 = "s_zz_ci_f76_r2";
    const sLib = "s_zz_ci_f76_lib";
    const sRefSrc = "s_zz_ci_f76_refsrc";
    const sRefDst1 = "s_zz_ci_f76_refdst1";
    const sRefDst2 = "s_zz_ci_f76_refdst2";

    await pg.query("DELETE FROM public.stores WHERE id = ANY($1)", [
      [sRace1, sRace2, sLib, sRefSrc, sRefDst1, sRefDst2],
    ]);

    await pg.query(
      `INSERT INTO public.stores (id, slug, name, phone, country_code, country_iso, plan, subscription_status, plan_expires_at, owner_id, model, active, is_published)
       VALUES
         ($1, 'zz-f76-r1', 'Race 1', '51999111231', '51', 'PE', 'pro', 'active', now() + interval '10 days', $6, 'grid', true, true),
         ($2, 'zz-f76-r2', 'Race 2', '51999111232', '51', 'PE', 'pro', 'active', now() + interval '10 days', $7, 'grid', true, true),
         ($3, 'zz-f76-liberar', 'Liberar URL', '51999111233', '51', 'PE', 'pro', 'active', now() + interval '10 days', $6, 'grid', true, true),
         ($4, 'zz-f76-referente', 'Referente', '51999111234', '51', 'PE', 'pro', 'active', now() + interval '10 days', $6, 'grid', true, true),
         ($5, 'zz-f76-referido-1', 'Referido 1', '51999111235', '51', 'PE', 'pro', 'trial', now() + interval '7 days', $7, 'grid', true, true)`,
      [sRace1, sRace2, sLib, sRefSrc, sRefDst1, ownerAId, ownerBId],
    );

    try {
      // (a) Dos tiendas intentando tomar el mismo enlace a la vez: 1 gana y 1 falla con 23505
      const [r1, r2] = await Promise.all([
        ownerAClient.from("stores").update({ slug: "zz-f76-carrera" }).eq("id", sRace1),
        ownerBClient.from("stores").update({ slug: "zz-f76-carrera" }).eq("id", sRace2),
      ]);
      const errors = [r1.error, r2.error].filter(Boolean);
      expect(errors).toHaveLength(1);
      expect(errors[0]?.code).toBe("23505");

      // (b) Super: "Pausar y liberar URL" (active=false + cambio de slug) deja el enlace libre
      const libRes = await superClient
        .from("stores")
        .update({ active: false, slug: "zz-f76-liberar-inactivo-ab12" })
        .eq("id", sLib);
      expect(libRes.error).toBeNull();

      const availAfterLib = await anonClient.rpc("check_slug_available", {
        p_slug: "zz-f76-liberar",
      });
      expect(availAfterLib.data).toBe(true);

      // (c) Premio de referido después de cambiar el enlace
      await pg.query(
        "UPDATE public.stores SET referred_by = 'zz-f76-referente' WHERE id = $1",
        [sRefDst1],
      );

      // Referente cambia su enlace
      const updRef = await ownerAClient
        .from("stores")
        .update({ slug: "zz-f76-referente-nuevo" })
        .eq("id", sRefSrc);
      expect(updRef.error).toBeNull();

      // El referido existente se actualizó al nuevo enlace
      const dst1Row = await pg.query("SELECT referred_by FROM public.stores WHERE id = $1", [
        sRefDst1,
      ]);
      expect(dst1Row.rows[0].referred_by).toBe("zz-f76-referente-nuevo");

      // Un referido nuevo que llega con ?ref=zz-f76-referente (enlace viejo) se normaliza al nuevo
      await pg.query(
        `INSERT INTO public.stores (id, slug, name, phone, country_code, country_iso, plan, referred_by, owner_id, model, active, is_published)
         VALUES ($1, 'zz-f76-referido-2', 'Referido 2', '51999111236', '51', 'PE', 'pro', 'zz-f76-referente', $2, 'grid', true, true)`,
        [sRefDst2, ownerBId],
      );
      const dst2Row = await pg.query("SELECT referred_by FROM public.stores WHERE id = $1", [
        sRefDst2,
      ]);
      expect(dst2Row.rows[0].referred_by).toBe("zz-f76-referente-nuevo");

      // Ejecutar process_referral_reward y verificar que el referente recibe +30 días
      const beforeExp = await pg.query(
        "SELECT plan_expires_at FROM public.stores WHERE id = $1",
        [sRefSrc],
      );
      const rewardRes = await superClient.rpc("process_referral_reward", {
        p_referred_store_id: sRefDst1,
        p_referred_plan: "pro",
        p_referred_price: 39.9,
      });
      expect(rewardRes.error).toBeNull();

      const afterExp = await pg.query(
        "SELECT plan_expires_at FROM public.stores WHERE id = $1",
        [sRefSrc],
      );
      const diffDays =
        (new Date(afterExp.rows[0].plan_expires_at).getTime() -
          new Date(beforeExp.rows[0].plan_expires_at).getTime()) /
        (1000 * 60 * 60 * 24);
      expect(diffDays).toBeGreaterThanOrEqual(29);
    } finally {
      await pg.query("DELETE FROM public.stores WHERE id = ANY($1)", [
        [sRace1, sRace2, sLib, sRefSrc, sRefDst1, sRefDst2],
      ]);
    }
  });

  it("F78 RF-78.6: share_events acepta style='navidad' y rechaza un estilo inválido", async () => {
    const okInsert = await ownerAClient.from("share_events").insert({
      store_id: "s_zz_ci_a",
      style: "navidad",
      size: "historia",
      source: "productos",
    });
    expect(okInsert.error).toBeNull();

    const badInsert = await ownerAClient.from("share_events").insert({
      store_id: "s_zz_ci_a",
      style: "invalido_f78",
      size: "historia",
      source: "productos",
    });
    expect(badInsert.error).not.toBeNull();
    expect(badInsert.error?.code).toBe("23514");

    await pg.query(
      "DELETE FROM public.share_events WHERE store_id = 's_zz_ci_a' AND style = 'navidad'",
    );
  });

  it("F78 RF-78.7: increment_views e increment_whatsapp_clicks sin permiso EXECUTE para PUBLIC, anon ni authenticated", async () => {
    const privs = await pg.query(`
      SELECT
        p.proname,
        p.oid::regprocedure::text AS sig,
        has_function_privilege('public', p.oid, 'EXECUTE') AS pub_exec,
        has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname IN ('increment_views', 'increment_whatsapp_clicks')
      ORDER BY p.proname
    `);
    expect(privs.rows.length).toBeGreaterThanOrEqual(2);
    for (const row of privs.rows) {
      expect(row.pub_exec, `${row.sig} PUBLIC`).toBe(false);
      expect(row.anon_exec, `${row.sig} anon`).toBe(false);
      expect(row.auth_exec, `${row.sig} authenticated`).toBe(false);
    }

    const anonViews = await anonClient.rpc("increment_views", {
      store_id_param: "s_zz_ci_a",
    });
    expect(anonViews.error).not.toBeNull();
    expect(anonViews.error?.code).toBe("42501");

    const anonClicks = await anonClient.rpc("increment_whatsapp_clicks", {
      store_id_param: "s_zz_ci_a",
    });
    expect(anonClicks.error).not.toBeNull();
    expect(anonClicks.error?.code).toBe("42501");
  });

  it("19. F77 auto_contrast: nace en false, RLS permite solo a la dueña, get_public_store la devuelve y pausa no cambia", async () => {
    const sPaused = "s_zz_f77_pausa";
    try {
      // 1. La columna nace en false en tiendas sembradas
      const initRow = await pg.query(
        "SELECT auto_contrast FROM public.stores WHERE id = 's_zz_ci_a'",
      );
      expect(initRow.rows[0].auto_contrast).toBe(false);

      const pubBefore = await anonClient.rpc("get_public_store", {
        store_slug: "zz-ci-tienda-a",
      });
      expect(pubBefore.error).toBeNull();
      expect(pubBefore.data.auto_contrast).toBe(false);

      // 2. La dueña A puede activar auto_contrast en su propia tienda
      const updOwn = await ownerAClient
        .from("stores")
        .update({ auto_contrast: true })
        .eq("id", "s_zz_ci_a")
        .select("id, auto_contrast");
      expect(updOwn.error).toBeNull();
      expect(updOwn.data?.[0]?.auto_contrast).toBe(true);

      // 3. La dueña A NO puede cambiar auto_contrast de la tienda de B (RLS)
      await ownerAClient
        .from("stores")
        .update({ auto_contrast: true })
        .eq("id", "s_zz_ci_b");
      const bRow = await pg.query(
        "SELECT auto_contrast FROM public.stores WHERE id = 's_zz_ci_b'",
      );
      expect(bRow.rows[0].auto_contrast).toBe(false);

      // 4. get_public_store devuelve auto_contrast = true para la tienda A
      const pubAfter = await anonClient.rpc("get_public_store", {
        store_slug: "zz-ci-tienda-a",
      });
      expect(pubAfter.error).toBeNull();
      expect(pubAfter.data.auto_contrast).toBe(true);

      // 5. Tienda en pausa conserva el payload reducido sin cambios (slug sin prefijo zz- porque store_access_state excluye zz-%)
      await pg.query(
        `INSERT INTO public.stores (id, slug, name, phone, country_code, country_iso, plan, subscription_status, plan_expires_at, owner_id, model, active, is_published, auto_contrast)
         VALUES ($1, 'f77-pausa-ci', 'Tienda Pausa F77', '51999111299', '51', 'PE', 'pro', 'expired', now() - interval '10 days', $2, 'grid', true, true, true)`,
        [sPaused, ownerAId],
      );
      await pg.query(
        `INSERT INTO public.app_config (key, value) VALUES ('pausa_activa', 'true'::jsonb)
         ON CONFLICT (key) DO UPDATE SET value = 'true'::jsonb`,
      );
      await pg.query(
        `INSERT INTO public.app_config (key, value) VALUES ('pausa_desde', to_jsonb((now() - interval '30 days')::text))
         ON CONFLICT (key) DO UPDATE SET value = to_jsonb((now() - interval '30 days')::text)`,
      );

      const pubPaused = await anonClient.rpc("get_public_store", {
        store_slug: "f77-pausa-ci",
      });
      expect(pubPaused.error).toBeNull();
      expect(pubPaused.data.paused).toBe(true);
      expect(pubPaused.data.products).toEqual([]);
      expect(pubPaused.data.total_products_count).toBe(0);
      expect(pubPaused.data.auto_contrast).toBeUndefined();
    } finally {
      await pg.query("UPDATE public.stores SET auto_contrast = false WHERE id = 's_zz_ci_a'");
      await pg.query("DELETE FROM public.stores WHERE id = $1", [sPaused]);
      await pg.query(
        `INSERT INTO public.app_config (key, value) VALUES ('pausa_activa', 'false'::jsonb)
         ON CONFLICT (key) DO UPDATE SET value = 'false'::jsonb`,
      );
    }
  });
});
