import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  ArrowLeft,
  LifeBuoy,
  Rocket,
  Package,
  Image as ImageIcon,
  Palette,
  Link2,
  Megaphone,
  Users,
  Settings,
  Share2,
  Star,
  Wrench,
  MessageCircle,
  ChevronDown,
  Lightbulb,
  AlertTriangle,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PanelHero } from "@/components/admin/PanelHero";
import { DIZI_SUPPORT_PHONE, buildWaUrl } from "@/lib/whatsapp";
import { useAuth } from "@/lib/auth";
import {
  ACTIVE_DESIGN_ROWS,
  AYUDA_CHAPTERS,
  AYUDA_QUICK_FAQS,
  filterAyudaChapters,
  type AyudaChapterData,
  type AyudaIconName,
  type AyudaItem,
} from "@/lib/ayuda-content";

export const Route = createFileRoute("/ayuda")({
  head: () => ({
    meta: [
      { title: "Centro de Ayuda — Dizi | Manual de uso" },
      {
        name: "description",
        content:
          "Manual completo de Dizi: cómo crear tu catálogo digital, subir productos, elegir diseño, usar Promociona, configurar vendedores, Link en Bio y renovar tu plan (con enlace conservado al menos 90 días en pausa).",
      },
      { name: "robots", content: "index, follow" },
      { rel: "canonical", href: "https://dizi.idenza.site/ayuda" },
    ],
  }),
  component: AyudaPage,
});

const WSP = buildWaUrl(DIZI_SUPPORT_PHONE, "Hola, necesito ayuda con mi catálogo Dizi");

const ICON_MAP: Record<AyudaIconName, React.ElementType> = {
  rocket: Rocket,
  package: Package,
  image: ImageIcon,
  palette: Palette,
  link: Link2,
  megaphone: Megaphone,
  users: Users,
  settings: Settings,
  share: Share2,
  star: Star,
  wrench: Wrench,
};

/* ---------------------------------- UI ---------------------------------- */

function Tip({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm my-3">
      <Lightbulb className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
      <p className="text-muted-foreground">{text}</p>
    </div>
  );
}

function Warn({ text, linkToTerminos }: { text: string; linkToTerminos?: boolean }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-sm my-3">
      <AlertTriangle
        className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
        aria-hidden="true"
      />
      <p className="text-amber-900 dark:text-amber-200">
        {text}
        {linkToTerminos && (
          <>
            {" "}
            <Link to="/terminos" className="underline font-semibold">
              Ver Términos y Condiciones
            </Link>
            .
          </>
        )}
      </p>
    </div>
  );
}

function Steps({ items }: { items: string[] }) {
  return (
    <ol className="space-y-2.5 my-3">
      {items.map((step, i) => (
        <li key={i} className="flex items-start gap-3 text-sm">
          <span className="shrink-0 w-6 h-6 rounded-full bg-primary text-dizi-ink text-xs font-bold flex items-center justify-center mt-px">
            {i + 1}
          </span>
          <span className="text-muted-foreground pt-0.5">{step}</span>
        </li>
      ))}
    </ol>
  );
}

function ActiveDesignsTable() {
  return (
    <div className="overflow-x-auto my-3 rounded-xl border bg-background">
      <table data-testid="ayuda-designs-table" className="w-full text-xs border-collapse">
        <thead>
          <tr className="border-b bg-muted/40 text-foreground">
            <th className="text-left py-2.5 px-3 font-semibold">Diseño</th>
            <th className="text-left py-2.5 px-3 font-semibold">Proporción base</th>
            <th className="text-left py-2.5 px-3 font-semibold">Medida sugerida</th>
          </tr>
        </thead>
        <tbody>
          {ACTIVE_DESIGN_ROWS.map((row) => (
            <tr key={row.id} className="border-b last:border-0">
              <td className="py-2 px-3 font-medium text-foreground">{row.nombre}</td>
              <td className="py-2 px-3 text-muted-foreground">{row.proporcionLabel}</td>
              <td className="py-2 px-3 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                {row.medidaSugerida}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ItemBlock({ item }: { item: AyudaItem }) {
  return (
    <div id={`item-${item.id}`} className="scroll-mt-6 pt-3 first:pt-1 space-y-2">
      <h3 className="font-bold text-foreground text-[15px] leading-snug">{item.question}</h3>
      {item.paragraphs.map((p, idx) => (
        <p key={idx} className="text-sm text-muted-foreground leading-relaxed">
          {p}
        </p>
      ))}
      {item.steps && <Steps items={item.steps} />}
      {item.showDesignsTable && <ActiveDesignsTable />}
      {item.tip && <Tip text={item.tip} />}
      {item.warn && <Warn text={item.warn} linkToTerminos={item.linkToTerminos} />}
    </div>
  );
}

function ChapterCard({
  chapter,
  items,
  open,
  onToggle,
}: {
  chapter: AyudaChapterData;
  items: AyudaItem[];
  open: boolean;
  onToggle: () => void;
}) {
  const Icon = ICON_MAP[chapter.icon];

  return (
    <section
      id={chapter.id}
      data-testid={`ayuda-chapter-${chapter.id}`}
      className="scroll-mt-4 bg-card rounded-2xl border shadow-xs overflow-hidden"
    >
      <button
        type="button"
        onClick={onToggle}
        className="w-full min-h-[56px] flex items-center gap-3 p-4 sm:p-5 text-left hover:bg-muted/40 transition-colors cursor-pointer"
        aria-expanded={open}
      >
        <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
          <Icon className="w-5 h-5 text-primary" aria-hidden="true" />
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="font-bold text-foreground leading-tight">{chapter.title}</h2>
          <p className="text-xs text-muted-foreground mt-0.5">{chapter.subtitle}</p>
        </div>
        <ChevronDown
          className={`w-5 h-5 text-muted-foreground shrink-0 transition-transform ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div className="px-4 sm:px-5 pb-5 pt-2 border-t divide-y divide-border/50 space-y-3">
          {items.map((item) => (
            <ItemBlock key={item.id} item={item} />
          ))}
        </div>
      )}
    </section>
  );
}

/* -------------------------------- Contenido -------------------------------- */

export function AyudaContent({ inAdminPanel = false }: { inAdminPanel?: boolean }) {
  const [query, setQuery] = useState("");
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set(["empezar"]));
  const { user } = useAuth();
  const hasSession = inAdminPanel || Boolean(user);

  const searchResult = useMemo(() => filterAyudaChapters(AYUDA_CHAPTERS, query), [query]);
  const hasQuery = searchResult.tokens.length > 0;

  const toggleChapter = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const openQuickFaq = (chapterId: string, itemId: string) => {
    setQuery("");
    setOpenIds((prev) => {
      const next = new Set(prev);
      next.add(chapterId);
      return next;
    });
    requestAnimationFrame(() => {
      const el = document.getElementById(`item-${itemId}`) ?? document.getElementById(chapterId);
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const openChapterFromIndex = (chapterId: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      next.add(chapterId);
      return next;
    });
  };

  return (
    <div
      className={
        inAdminPanel
          ? "space-y-5 max-w-4xl w-full mx-auto px-2 sm:px-4 pb-24 lg:pb-12"
          : "min-h-screen bg-muted/30"
      }
    >
      {/* Header público */}
      {!inAdminPanel && (
        <div className="bg-background border-b">
          <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
            <Button variant="ghost" asChild className="gap-2 min-h-[44px]">
              <Link to={hasSession ? "/admin/dashboard" : "/"}>
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />{" "}
                {hasSession ? "Volver al panel" : "Volver al inicio"}
              </Link>
            </Button>
            <img
              src="/images/icono-96.webp"
              alt="Dizi"
              width="32"
              height="32"
              className="h-8 w-8 object-contain"
            />
          </div>
        </div>
      )}

      {/* Cabecera: PanelHero dentro del panel o Hero limpio en /ayuda pública */}
      {inAdminPanel ? (
        <PanelHero
          title="Centro de Ayuda"
          subtitle="Respuestas cortas y claras para usar Dizi desde tu celular, sin tecnicismos."
          action={
            <Button
              asChild
              variant="outline"
              className="min-h-[44px] w-full sm:w-auto gap-2 bg-dizi-cream/10 hover:bg-dizi-cream/20 text-dizi-cream border-dizi-cream/30 font-semibold"
            >
              <Link to="/admin/dashboard">
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Volver al panel</span>
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="bg-background border-b">
          <div className="max-w-4xl mx-auto px-4 py-8 sm:py-10">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center shrink-0">
                <LifeBuoy className="w-6 h-6 text-primary" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Centro de Ayuda</h1>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Todo lo que necesitas saber para usar Dizi desde tu celular
                </p>
              </div>
            </div>
            <p className="text-muted-foreground text-sm leading-relaxed max-w-2xl">
              No hace falta saber de tecnología ni de diseño. Busca tu duda abajo o abre el tema que
              necesites.
            </p>
          </div>
        </div>
      )}

      <div className={inAdminPanel ? "space-y-5" : "max-w-4xl mx-auto px-4 py-6 sm:py-8 space-y-5"}>
        {/* Buscador en vivo */}
        <div className="bg-card rounded-2xl border shadow-xs p-4 space-y-3">
          <label
            htmlFor="ayuda-search-input"
            className="text-xs font-bold uppercase tracking-wider text-muted-foreground block"
          >
            Buscar en la ayuda
          </label>
          <div className="relative flex items-center">
            <Search
              className="w-4 h-4 text-muted-foreground absolute left-3.5 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="ayuda-search-input"
              data-testid="ayuda-search-input"
              type="text"
              inputMode="search"
              role="searchbox"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ej: yape, diseño, vendedor, foto, pausa..."
              className="w-full min-h-[44px] rounded-xl border border-input bg-background pl-10 pr-12 py-2.5 text-base sm:text-sm outline-none focus:ring-2 focus:ring-primary"
            />
            {query.length > 0 && (
              <button
                type="button"
                data-testid="ayuda-search-clear"
                onClick={() => setQuery("")}
                aria-label="Limpiar búsqueda"
                className="absolute right-0.5 h-11 w-11 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {hasQuery && (
            <p
              data-testid="ayuda-search-count"
              role="status"
              aria-live="polite"
              className="text-xs font-medium text-muted-foreground"
            >
              {searchResult.totalMatches === 0
                ? "Sin resultados para tu búsqueda"
                : searchResult.totalMatches === 1
                  ? "1 resultado encontrado"
                  : `${searchResult.totalMatches} resultados encontrados`}
            </p>
          )}
        </div>

        {/* 5 dudas frecuentes (accesos rápidos) */}
        {!hasQuery && (
          <div className="space-y-2.5" data-testid="ayuda-quick-faqs">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground px-1">
              Dudas frecuentes
            </p>
            <div className="flex flex-wrap gap-2">
              {AYUDA_QUICK_FAQS.map((faq) => (
                <button
                  key={faq.id}
                  type="button"
                  data-testid={`ayuda-quick-faq-${faq.id}`}
                  onClick={() => openQuickFaq(faq.chapterId, faq.itemId)}
                  className="min-h-[44px] text-left text-xs sm:text-sm font-semibold px-3.5 py-2 rounded-xl border bg-card hover:border-primary hover:bg-primary/5 text-foreground transition-colors cursor-pointer"
                >
                  {faq.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Índice compacto (solo cuando no hay búsqueda activa) */}
        {!hasQuery && (
          <div className="bg-card rounded-2xl border shadow-xs p-4 sm:p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
              Temas de la guía
            </p>
            <div className="grid sm:grid-cols-2 gap-1">
              {AYUDA_CHAPTERS.map((c) => {
                const Icon = ICON_MAP[c.icon];
                return (
                  <a
                    key={c.id}
                    href={`#${c.id}`}
                    onClick={() => openChapterFromIndex(c.id)}
                    className="min-h-[44px] flex items-center gap-2.5 text-sm text-muted-foreground hover:text-primary px-2 rounded-lg hover:bg-muted/40 transition-colors"
                  >
                    <Icon className="w-4 h-4 shrink-0 text-primary/80" aria-hidden="true" />
                    <span className="truncate">{c.title}</span>
                  </a>
                );
              })}
            </div>
          </div>
        )}

        {/* Resultados o lista de capítulos */}
        {hasQuery && searchResult.totalMatches === 0 ? (
          <div
            data-testid="ayuda-search-empty"
            className="bg-card rounded-2xl border border-dashed p-6 sm:p-8 text-center space-y-4"
          >
            <div className="space-y-1">
              <p className="font-bold text-foreground">
                No encontramos resultados para &ldquo;{query.trim()}&rdquo;
              </p>
              <p className="text-sm text-muted-foreground">
                Prueba con otra palabra más corta o escríbenos directo por WhatsApp.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => setQuery("")}
                className="min-h-[44px] w-full sm:w-auto font-semibold"
              >
                Limpiar búsqueda
              </Button>
              <Button
                asChild
                className="min-h-[44px] w-full sm:w-auto font-bold bg-primary hover:bg-primary/90 text-dizi-ink gap-2"
              >
                <a href={WSP} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="w-4 h-4" aria-hidden="true" />
                  <span>Preguntar por WhatsApp</span>
                </a>
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {searchResult.chapters.map(({ chapter, matchedItems }) => (
              <ChapterCard
                key={chapter.id}
                chapter={chapter}
                items={matchedItems}
                open={hasQuery || openIds.has(chapter.id)}
                onToggle={() => toggleChapter(chapter.id)}
              />
            ))}
          </div>
        )}

        {/* Cierre / soporte directo */}
        <div className="rounded-2xl border bg-primary/5 p-6 text-center space-y-4">
          <div className="space-y-1">
            <h2 className="font-bold text-foreground">¿No encontraste tu respuesta?</h2>
            <p className="text-sm text-muted-foreground">
              Escríbenos por WhatsApp y te ayudamos con tu catálogo directamente.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button
              asChild
              className="min-h-[44px] font-bold bg-primary hover:bg-primary/90 text-dizi-ink gap-2"
            >
              <a href={WSP} target="_blank" rel="noopener noreferrer">
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                <span>Hablar por WhatsApp</span>
              </a>
            </Button>
            <Button variant="outline" asChild className="min-h-[44px]">
              <Link to="/novedades">Novedades y preguntas frecuentes</Link>
            </Button>
          </div>
        </div>
      </div>

      {/* Footer público */}
      {!inAdminPanel && (
        <div className="text-center py-6 px-4 text-xs text-muted-foreground border-t bg-background">
          &copy; {new Date().getFullYear()} Dizi &mdash; Idenza &middot;{" "}
          <Link to={hasSession ? "/admin/dashboard" : "/"} className="hover:underline text-primary">
            {hasSession ? "Volver al panel" : "Volver al inicio"}
          </Link>
        </div>
      )}
    </div>
  );
}

function AyudaPage() {
  return <AyudaContent />;
}
