import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

const mockSelect = vi.hoisted(() => vi.fn());
const mockEq = vi.hoisted(() => vi.fn());
const mockGetSession = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: mockGetSession,
    },
    from: vi.fn((table: string) => {
      if (table === "stores") {
        return {
          select: mockSelect,
        };
      }
      return {
        select: vi.fn().mockResolvedValue({ data: [], error: null }),
      };
    }),
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
  },
  invokeRpcWithRetry: vi.fn().mockResolvedValue({ data: null, error: null }),
}));

import { useApp } from "@/lib/store";

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "test") continue;
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe("F66 Hotfix — Blindaje de relaciones embebidas en PostgREST", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({
      data: {
        session: {
          user: {
            id: "user-owner-1",
            app_metadata: { role: "store_owner" },
            user_metadata: {},
          },
        },
      },
      error: null,
    });
    mockEq.mockResolvedValue({ data: [], error: null });
    mockSelect.mockReturnValue({ eq: mockEq });
  });

  it("fetchData usa hints explícitos de FK para categories y products", async () => {
    await useApp.getState().fetchData(true);

    expect(mockSelect).toHaveBeenCalledTimes(1);
    const selectArg = mockSelect.mock.calls[0][0] as string;
    expect(selectArg).toContain("categories!categories_store_id_fkey(*)");
    expect(selectArg).toContain("products!products_store_id_fkey(*)");
    expect(selectArg).not.toMatch(/(?<![!\w])categories\(\*\)/);
    expect(selectArg).not.toMatch(/(?<![!\w])products\(\*\)/);
    expect(mockEq).toHaveBeenCalledWith("owner_id", "user-owner-1");
  });

  it("ningún .select() en src/ usa relaciones embebidas (*) sin hint explícito (!)", () => {
    const srcDir = path.resolve(process.cwd(), "src");
    const files = collectSourceFiles(srcDir);
    const violations: string[] = [];

    // Busca .select("... tabla(*) ...") donde tabla(*) no esté precedida por !fk_name
    const selectCallRegex = /\.select\(\s*["'`]([^"'`]+)["'`]\s*\)/g;
    const unhintedEmbedRegex = /(?<![!\w])([a-z_][a-z0-9_]*)\(\*\)/g;

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      let match: RegExpExecArray | null;
      while ((match = selectCallRegex.exec(content)) !== null) {
        const selectStr = match[1];
        const bad = selectStr.match(unhintedEmbedRegex);
        if (bad) {
          violations.push(
            `${path.relative(process.cwd(), file)}: ${selectStr} (${bad.join(", ")})`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
