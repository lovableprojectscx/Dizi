import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  // Carga todas las variables de entorno y las asigna a process.env para endpoints de servidor
  const env = loadEnv(mode, process.cwd(), "");
  Object.assign(process.env, env);

  return {
    plugins: [
      // autoCodeSplitting: parte el bundle por ruta. Sin esto, quien abre un catalogo
      // publico descarga tambien todo el panel de administracion (~9000 lineas que nunca usa).
      TanStackRouterVite({
        autoCodeSplitting: true,
        routeFileIgnorePattern: ".*\\.test\\.(ts|tsx)$",
      }),
      react(),
      tailwindcss(),
      tsconfigPaths(),
      {
        name: "dizi-build-meta",
        transformIndexHtml() {
          const buildSha =
            (
              process.env.CF_PAGES_COMMIT_SHA ||
              process.env.VERCEL_GIT_COMMIT_SHA ||
              "local"
            ).trim() || "local";
          return [
            {
              tag: "meta",
              attrs: {
                name: "dizi-build",
                content: buildSha,
              },
              injectTo: "head",
            },
          ];
        },
      },
      {
        name: "api-routes-dev-server",
        configureServer(server) {
          server.middlewares.use(async (req, res, next) => {
            const url = new URL(req.url || "", `http://${req.headers.host}`);

            if (url.pathname.startsWith("/api/")) {
              const endpoint = url.pathname.replace(/^\/api\//, "").replace(/\/$/, "");

              // Evitar ataques de directory traversal en local
              if (endpoint.includes("..") || endpoint.includes("/") || endpoint.includes("\\")) {
                return next();
              }

              try {
                const fs = await import("fs");
                const path = await import("path");
                const filePath = path.resolve(process.cwd(), `api/${endpoint}.ts`);

                if (!fs.existsSync(filePath)) {
                  return next();
                }

                // Cargar y compilar el módulo serverless local de forma dinámica
                const module = await server.ssrLoadModule(`./api/${endpoint}.ts`);

                // Extender res con polyfills de Express (status y json)
                const resExtended = res as any;
                if (!resExtended.status) {
                  resExtended.status = function (statusCode: number) {
                    this.statusCode = statusCode;
                    return this;
                  };
                }
                if (!resExtended.json) {
                  resExtended.json = function (data: any) {
                    this.setHeader("Content-Type", "application/json");
                    this.end(JSON.stringify(data));
                    return this;
                  };
                }

                // Extender req con parámetros de consulta parsed
                const reqExtended = req as any;
                reqExtended.query = Object.fromEntries(url.searchParams.entries());

                // Parsear cuerpo de la petición si es un método de escritura
                if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH") {
                  let body = "";
                  req.on("data", (chunk) => {
                    body += chunk.toString();
                  });
                  req.on("end", async () => {
                    try {
                      reqExtended.body = body ? JSON.parse(body) : {};
                    } catch {
                      reqExtended.body = {};
                    }
                    try {
                      await module.default(reqExtended, resExtended);
                    } catch (handlerErr) {
                      next(handlerErr);
                    }
                  });
                } else {
                  await module.default(reqExtended, resExtended);
                }
              } catch (err) {
                next(err);
              }
            } else {
              next();
            }
          });
        },
      },
    ],
    build: {
      target: "es2020",
      chunkSizeWarningLimit: 600,
      modulePreload: {
        resolveDependencies(filename, deps) {
          return deps.filter(
            (dep) =>
              !dep.includes("vendor-pdf") &&
              !dep.includes("vendor-charts") &&
              !dep.includes("vendor-leaflet") &&
              !dep.includes("vendor-supabase")
          );
        },
      },
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (
              id.includes("preload-helper") ||
              id.includes("commonjsHelpers") ||
              id.includes("node_modules/tslib") ||
              id.includes("node_modules/clsx") ||
              id.includes("node_modules/tailwind-merge")
            ) {
              return "vendor-core";
            }
            if (id.includes("node_modules/lucide-react/")) {
              return "vendor-icons";
            }
            if (
              id.includes("node_modules/jspdf") ||
              id.includes("node_modules/html2canvas") ||
              id.includes("node_modules/canvg") ||
              id.includes("node_modules/dompurify")
            ) {
              return "vendor-pdf";
            }
            if (id.includes("node_modules/recharts")) {
              return "vendor-charts";
            }
            if (id.includes("node_modules/@radix-ui/")) {
              return "vendor-radix";
            }
            if (id.includes("node_modules/leaflet")) {
              return "vendor-leaflet";
            }
            if (id.includes("node_modules/@supabase/")) {
              return "vendor-supabase";
            }
          },
        },
      },
    },
    resolve: {
      alias: {
        "@": "/src",
      },
    },
  };
});
