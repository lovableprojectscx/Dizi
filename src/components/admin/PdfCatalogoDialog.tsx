/**
 * @file PdfCatalogoDialog.tsx
 * @description Ventana de creación y exportación del Catálogo en PDF (F75).
 * 5 estados: elegir (con vista previa real en canvas y fila de 5 estilos), creando,
 * faltan fotos (reintentar o crear igual), listo (compartir/descargar) y error.
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Store } from "@/lib/types";
import { getCardImageUrl } from "@/lib/image-utils";
import {
  construirDatosPdf,
  crearCatalogoPdf,
  dibujarPortadaEnCanvas,
  normalizarHex,
  textoCampanaPorDefecto,
  type AvancePdf,
  type EstiloPdf,
  type OpcionesPdf,
  type ResultadoPdf,
} from "@/lib/pdf-catalogo";
import {
  guardarPreferenciasPdf,
  leerPreferenciasPdf,
  limpiarPreferenciasPdf,
  MAX_CAMPANA_PDF,
  MAX_FRASE_PDF,
} from "@/lib/pdf-catalogo/preferencias";

export interface PdfCatalogoDialogProps {
  store: Store;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type FaseVentana = "elegir" | "creando" | "faltan" | "listo" | "error";

const ESTILOS_LISTA: ReadonlyArray<{ id: EstiloPdf; nombre: string }> = [
  { id: "revista", nombre: "Revista" },
  { id: "arco", nombre: "Arco" },
  { id: "bloques", nombre: "Bloques" },
  { id: "postal", nombre: "Postal" },
  { id: "vitrina", nombre: "Vitrina" },
];

const COLORES_SUGERIDOS: readonly string[] = [
  "#1c1917",
  "#b91c1c",
  "#c2410c",
  "#15803d",
  "#1d4ed8",
  "#6d28d9",
  "#be185d",
];

const EMOJI_RE = /\p{Extended_Pictographic}/u;

export function contieneEmojis(texto: string): boolean {
  return EMOJI_RE.test(texto);
}

export function esNavegadorInternoSocial(userAgent?: string): boolean {
  const ua =
    userAgent ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  return /Instagram|FBAN|FBAV|FB_IAB|TikTok|BytedanceWebview|musical_ly/i.test(ua);
}

export function esErrorCargaModulo(err: unknown): boolean {
  if (!err) return false;
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
    msg,
  );
}

function formatearPesoBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function nombreEstilo(id: EstiloPdf): string {
  return ESTILOS_LISTA.find((e) => e.id === id)?.nombre ?? "Vitrina";
}

export function PdfCatalogoDialog({ store, open, onOpenChange }: PdfCatalogoDialogProps) {
  // Datos base para conocer el estilo sugerido, defaults y lista exacta de productos elegibles (V5)
  const datosBase = useMemo(() => construirDatosPdf(store, {}), [store]);

  // V5: lista de fotos de portada sale de construirDatosPdf (excluye ejemplos, ocultos y exceso del plan)
  const productosConFoto = useMemo(() => {
    const vistos = new Set<string>();
    const lista = [];
    for (const p of datosBase.productos) {
      if (!p.imagen) continue;
      const url = p.imagen.trim();
      if (!url || vistos.has(url)) continue;
      vistos.add(url);
      lista.push(p);
    }
    return lista;
  }, [datosBase.productos]);

  const fotosValidasSet = useMemo(
    () => new Set(productosConFoto.map((p) => p.imagen!.trim())),
    [productosConFoto],
  );

  const colorTiendaHex = useMemo(
    () => normalizarHex(store.brandColor).toLowerCase(),
    [store.brandColor],
  );
  const campanaDefault = useMemo(() => textoCampanaPorDefecto(), []);

  // Estado de preferencias elegidas por la usuaria
  const [estilo, setEstilo] = useState<EstiloPdf>(datosBase.estiloSugerido);
  const [colorElegido, setColorElegido] = useState<string | null>(null);
  const [fotoPortadaElegida, setFotoPortadaElegida] = useState<string | null>(null);
  const [fraseElegida, setFraseElegida] = useState<string>("");
  const [campanaElegida, setCampanaElegida] = useState<string>("");

  // Estado de UI
  const [fase, setFase] = useState<FaseVentana>("elegir");
  const [cancelarListo, setCancelarListo] = useState(false);
  const [personalizarAbierto, setPersonalizarAbierto] = useState(false);
  const [limiteFotosVisibles, setLimiteFotosVisibles] = useState(12);
  const [cargandoPreview, setCargandoPreview] = useState(true);
  const [previewSnapshotUrl, setPreviewSnapshotUrl] = useState<string | null>(null);
  const [avance, setAvance] = useState<AvancePdf>({ actual: 0, total: 1, fase: "fuentes" });
  const [resultadoPendiente, setResultadoPendiente] = useState<ResultadoPdf | null>(null);
  const [resultadoListo, setResultadoListo] = useState<ResultadoPdf | null>(null);
  const [archivoPdfListo, setArchivoPdfListo] = useState<File | null>(null);
  const [errorMensaje, setErrorMensaje] = useState<string>("");
  const [errorEsChunk, setErrorEsChunk] = useState(false);
  const [avisoCompartir, setAvisoCompartir] = useState<string | null>(null);
  const [linkCopiado, setLinkCopiado] = useState(false);

  // Refs de control y caché de fotos compartida entre vista previa y reintentos
  const fotosCacheRef = useRef<Map<string, Blob>>(new Map());
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniCanvasRefs = useRef<Record<EstiloPdf, HTMLCanvasElement | null>>({
    revista: null,
    arco: null,
    bloques: null,
    postal: null,
    vitrina: null,
  });
  const radioRefs = useRef<Record<EstiloPdf, HTMLButtonElement | null>>({
    revista: null,
    arco: null,
    bloques: null,
    postal: null,
    vitrina: null,
  });
  const previewAbortRef = useRef<AbortController | null>(null);
  const miniAbortRef = useRef<AbortController | null>(null);
  const genAbortRef = useRef<AbortController | null>(null);
  const generandoRef = useRef(false);
  const primerRenderPreviewRef = useRef(true);
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const inicializadoStoreRef = useRef<string | null>(null);
  const faseRef = useRef<FaseVentana>(fase);
  faseRef.current = fase;
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const historyPushedRef = useRef(false);
  // Opciones con las que se dibujó la portada guardada: evita mostrar en "Listo" la de otro estilo
  const snapshotOpcionesRef = useRef<OpcionesPdf | null>(null);

  // Cargar preferencias guardadas al abrir la ventana
  useEffect(() => {
    if (!open) return;
    if (inicializadoStoreRef.current === store.id) return;
    inicializadoStoreRef.current = store.id;

    const prefs = leerPreferenciasPdf(store.id, fotosValidasSet);
    setEstilo(prefs.estilo ?? datosBase.estiloSugerido);
    setColorElegido(prefs.color ?? null);
    setFotoPortadaElegida(prefs.fotoPortada ?? null);
    setFraseElegida(prefs.frase ?? "");
    setCampanaElegida(prefs.campana ?? "");
    setFase("elegir");
    setPersonalizarAbierto(false);
    setLimiteFotosVisibles(12);
    setAvisoCompartir(null);
    setLinkCopiado(false);
    primerRenderPreviewRef.current = true;
  }, [open, store.id, fotosValidasSet, datosBase.estiloSugerido]);

  // Limpiar recursos al cerrar la ventana
  useEffect(() => {
    if (open) return;
    previewAbortRef.current?.abort();
    miniAbortRef.current?.abort();
    genAbortRef.current?.abort();
    generandoRef.current = false;
    inicializadoStoreRef.current = null;
    setFase("elegir");
    setPreviewSnapshotUrl(null);
    setResultadoPendiente(null);
    setResultadoListo(null);
    setArchivoPdfListo(null);
    setAvisoCompartir(null);
    setErrorMensaje("");
    setErrorEsChunk(false);
  }, [open]);

  // Limpiar cualquier ObjectURL pendiente al desmontar
  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      previewAbortRef.current?.abort();
      miniAbortRef.current?.abort();
      genAbortRef.current?.abort();
      urls.forEach((u) => {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      });
      urls.clear();
    };
  }, []);

  // Opciones activas para construir datos, vista previa y PDF final
  const opcionesActivas = useMemo<OpcionesPdf>(
    () => ({
      estilo,
      color: colorElegido,
      fotoPortada: fotoPortadaElegida,
      frase: fraseElegida.trim().length > 0 ? fraseElegida : null,
      campana: campanaElegida.trim().length > 0 ? campanaElegida : null,
    }),
    [estilo, colorElegido, fotoPortadaElegida, fraseElegida, campanaElegida],
  );

  // Datos reales que saldrán en el PDF (conteos exactos: diseno.md §13)
  const datosActivos = useMemo(
    () => construirDatosPdf(store, opcionesActivas),
    [store, opcionesActivas],
  );

  // Guardar preferencias al cambiar
  const persistirPreferencias = useCallback(
    (next: {
      estilo: EstiloPdf;
      color: string | null;
      fotoPortada: string | null;
      frase: string;
      campana: string;
    }) => {
      guardarPreferenciasPdf(store.id, {
        estilo: next.estilo,
        color: next.color ?? undefined,
        fotoPortada: next.fotoPortada ?? undefined,
        frase: next.frase || undefined,
        campana: next.campana || undefined,
      });
    },
    [store.id],
  );

  // Paleta de colores para Personalizar: primero el de la tienda, luego 7 sugeridos sin duplicar
  const opcionesColor = useMemo(() => {
    const lista = [colorTiendaHex];
    for (const hex of COLORES_SUGERIDOS) {
      if (!lista.includes(hex.toLowerCase()) && lista.length < 8) {
        lista.push(hex.toLowerCase());
      }
    }
    return lista;
  }, [colorTiendaHex]);

  const mostrarSugerenciaRubro = useMemo(() => {
    const n = (store.niche || "").trim().toLowerCase();
    return n.length > 0 && n !== "general";
  }, [store.niche]);

  // Dibujar miniaturas secuencialmente DESPUÉS de la portada grande
  const dibujarMiniaturasSecuencial = useCallback(
    async (signal: AbortSignal) => {
      for (const item of ESTILOS_LISTA) {
        if (signal.aborted) return;
        const miniCanvas = miniCanvasRefs.current[item.id];
        if (!miniCanvas) continue;
        try {
          await dibujarPortadaEnCanvas(
            store,
            {
              ...opcionesActivas,
              estilo: item.id,
            },
            miniCanvas,
            {
              signal,
              fotos: fotosCacheRef.current,
              escala: 0.45,
            },
          );
        } catch {
          // Si se cancela o falla una miniatura, continuar con el resto
        }
      }
    },
    [store, opcionesActivas],
  );

  // Vista previa grande con debounce de 250 ms y cancelación de la anterior
  useEffect(() => {
    if (!open || fase !== "elegir") return;

    previewAbortRef.current?.abort();
    miniAbortRef.current?.abort();

    const delay = primerRenderPreviewRef.current ? 0 : 250;
    primerRenderPreviewRef.current = false;

    setCargandoPreview(true);
    const controller = new AbortController();
    previewAbortRef.current = controller;

    const timer = window.setTimeout(async () => {
      if (controller.signal.aborted) return;
      const canvas = previewCanvasRef.current;
      if (!canvas) return;
      try {
        await dibujarPortadaEnCanvas(store, opcionesActivas, canvas, {
          signal: controller.signal,
          fotos: fotosCacheRef.current,
          escala: 1.5,
        });
        if (!controller.signal.aborted) {
          try {
            setPreviewSnapshotUrl(canvas.toDataURL("image/jpeg", 0.9));
            snapshotOpcionesRef.current = opcionesActivas;
          } catch {
            // ignore
          }
          setCargandoPreview(false);
          // Ahora dibujar las 5 miniaturas una por una
          const miniCtrl = new AbortController();
          miniAbortRef.current = miniCtrl;
          void dibujarMiniaturasSecuencial(miniCtrl.signal);
        }
      } catch {
        if (!controller.signal.aborted) {
          setCargandoPreview(false);
        }
      }
    }, delay);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
      miniAbortRef.current?.abort();
    };
  }, [open, fase, store, opcionesActivas, dibujarMiniaturasSecuencial]);

  // Protección contra doble toque accidental en "Crear PDF" que aterrice sobre "Cancelar"
  useEffect(() => {
    if (fase !== "creando") {
      setCancelarListo(false);
      return;
    }
    setCancelarListo(false);
    const id = window.setTimeout(() => setCancelarListo(true), 350);
    return () => window.clearTimeout(id);
  }, [fase]);

  // V1: Una sola entrada en el historial por ventana abierta, conservando el estado de TanStack Router.
  // - En Creando: "Atrás" cancela y vuelve a Elegir (re-empuja la guardia).
  // - En Elegir / Faltan / Listo / Error: "Atrás" cierra la ventana y se queda en la misma página.
  // - Al cerrar por X / Escape / fuera: retira la entrada con history.back() para dejar el historial limpio.
  useEffect(() => {
    if (typeof window === "undefined") return;

    const pushGuardEntry = () => {
      try {
        const prev =
          window.history.state && typeof window.history.state === "object"
            ? (window.history.state as Record<string, unknown>)
            : {};
        window.history.pushState({ ...prev, __diziPdfDialog: true }, "");
        historyPushedRef.current = true;
      } catch {
        historyPushedRef.current = false;
      }
    };

    if (!open) {
      if (historyPushedRef.current) {
        historyPushedRef.current = false;
        try {
          window.history.back();
        } catch {
          // ignore
        }
      }
      return;
    }

    if (!historyPushedRef.current) {
      pushGuardEntry();
    }

    const handlePopState = () => {
      if (faseRef.current === "creando") {
        genAbortRef.current?.abort();
        generandoRef.current = false;
        setFase("elegir");
        pushGuardEntry();
        return;
      }
      historyPushedRef.current = false;
      onOpenChangeRef.current(false);
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, [open]);

  const handleSeleccionarEstilo = (nuevo: EstiloPdf) => {
    setEstilo(nuevo);
    persistirPreferencias({
      estilo: nuevo,
      color: colorElegido,
      fotoPortada: fotoPortadaElegida,
      frase: fraseElegida,
      campana: campanaElegida,
    });
  };

  const handleSeleccionarColor = (hex: string) => {
    const limpio = hex.toLowerCase();
    const valor = limpio === colorTiendaHex ? null : limpio;
    setColorElegido(valor);
    persistirPreferencias({
      estilo,
      color: valor,
      fotoPortada: fotoPortadaElegida,
      frase: fraseElegida,
      campana: campanaElegida,
    });
  };

  const handleSeleccionarFoto = (url: string) => {
    const valor = fotoPortadaElegida === url ? null : url;
    setFotoPortadaElegida(valor);
    persistirPreferencias({
      estilo,
      color: colorElegido,
      fotoPortada: valor,
      frase: fraseElegida,
      campana: campanaElegida,
    });
  };

  const handleCambiarFrase = (valor: string) => {
    const recortado = valor.slice(0, MAX_FRASE_PDF);
    setFraseElegida(recortado);
    persistirPreferencias({
      estilo,
      color: colorElegido,
      fotoPortada: fotoPortadaElegida,
      frase: recortado,
      campana: campanaElegida,
    });
  };

  const handleCambiarCampana = (valor: string) => {
    const recortado = valor.slice(0, MAX_CAMPANA_PDF);
    setCampanaElegida(recortado);
    persistirPreferencias({
      estilo,
      color: colorElegido,
      fotoPortada: fotoPortadaElegida,
      frase: fraseElegida,
      campana: recortado,
    });
  };

  const handleRestablecerTienda = () => {
    limpiarPreferenciasPdf(store.id);
    setEstilo(datosBase.estiloSugerido);
    setColorElegido(null);
    setFotoPortadaElegida(null);
    setFraseElegida("");
    setCampanaElegida("");
  };

  const handleRadioKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      nextIndex = (index + 1) % ESTILOS_LISTA.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      nextIndex = (index - 1 + ESTILOS_LISTA.length) % ESTILOS_LISTA.length;
    }
    if (nextIndex !== null) {
      e.preventDefault();
      const siguiente = ESTILOS_LISTA[nextIndex].id;
      handleSeleccionarEstilo(siguiente);
      radioRefs.current[siguiente]?.focus();
    }
  };

  const pasarAListo = useCallback((res: ResultadoPdf) => {
    setResultadoPendiente(null);
    setResultadoListo(res);
    setAvisoCompartir(null);
    setLinkCopiado(false);
    try {
      const file = new File([res.blob], res.nombre, { type: "application/pdf" });
      setArchivoPdfListo(file);
    } catch {
      setArchivoPdfListo(null);
    }
    setFase("listo");
  }, []);

  const iniciarGeneracion = useCallback(async () => {
    // Protección síncrona contra doble toque
    if (generandoRef.current) return;
    if (datosActivos.totalProductos === 0) return;
    generandoRef.current = true;

    // Cancelar vista previa en curso (las descargas compartidas siguen seguras por fotos.ts)
    previewAbortRef.current?.abort();
    miniAbortRef.current?.abort();

    const controller = new AbortController();
    genAbortRef.current = controller;

    setErrorMensaje("");
    setErrorEsChunk(false);
    setAvisoCompartir(null);
    setResultadoPendiente(null);
    setAvance({
      actual: 0,
      total: Math.max(1, datosActivos.totalProductos),
      fase: "fuentes",
    });
    setFase("creando");

    // Si se tocó "Crear PDF" antes de terminar la vista previa, la portada guardada es de otra elección
    if (snapshotOpcionesRef.current !== opcionesActivas) {
      snapshotOpcionesRef.current = null;
      setPreviewSnapshotUrl(null);
      const lienzoPortada = document.createElement("canvas");
      dibujarPortadaEnCanvas(store, opcionesActivas, lienzoPortada, {
        signal: controller.signal,
        fotos: fotosCacheRef.current,
        escala: 1.5,
      })
        .then(() => {
          if (controller.signal.aborted) return;
          setPreviewSnapshotUrl(lienzoPortada.toDataURL("image/jpeg", 0.9));
          snapshotOpcionesRef.current = opcionesActivas;
        })
        .catch(() => {
          // Sin portada: se muestra el ícono; el PDF no depende de esto
        });
    }

    try {
      const res = await crearCatalogoPdf(store, opcionesActivas, {
        signal: controller.signal,
        fotos: fotosCacheRef.current,
        onAvance: (av) => {
          if (!controller.signal.aborted) {
            setAvance(av);
          }
        },
      });

      if (controller.signal.aborted) return;

      if (res.fotosFallidas.length > 0) {
        // El PDF incompleto NO se entrega antes de que la persona decida
        setResultadoPendiente(res);
        setFase("faltan");
      } else {
        pasarAListo(res);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof DOMException && err.name === "AbortError") {
        setFase("elegir");
        return;
      }
      const esChunk = esErrorCargaModulo(err);
      setErrorEsChunk(esChunk);
      setErrorMensaje(
        esChunk
          ? "Hubo una actualización de DIZI. Recarga la página para crear tu PDF."
          : "No pudimos crear tu catálogo en PDF. Revisa tu conexión e inténtalo de nuevo.",
      );
      setFase("error");
    } finally {
      generandoRef.current = false;
      if (genAbortRef.current === controller) {
        genAbortRef.current = null;
      }
    }
  }, [datosActivos.totalProductos, store, opcionesActivas, pasarAListo]);

  const handleCancelarCreacion = () => {
    genAbortRef.current?.abort();
    generandoRef.current = false;
    setFase("elegir");
  };

  const handleCrearIgual = () => {
    if (!resultadoPendiente) return;
    pasarAListo(resultadoPendiente);
  };

  const puedeCompartir = useMemo(() => {
    if (!archivoPdfListo) return false;
    if (typeof navigator === "undefined") return false;
    if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") {
      return false;
    }
    try {
      return navigator.canShare({ files: [archivoPdfListo] });
    } catch {
      return false;
    }
  }, [archivoPdfListo]);

  const esInAppSinCompartir = useMemo(
    () => !puedeCompartir && esNavegadorInternoSocial(),
    [puedeCompartir],
  );

  // Compartir llamado DIRECTO en el toque, sin await previo y sin `text`
  const handleCompartir = () => {
    if (!archivoPdfListo || typeof navigator === "undefined" || !navigator.share) return;
    setAvisoCompartir(null);
    navigator
      .share({
        files: [archivoPdfListo],
        title: store.name,
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") {
          // La persona cerró la hoja de compartir: no es error
          return;
        }
        setAvisoCompartir("No se pudo abrir compartir. Puedes descargar el archivo abajo.");
      });
  };

  // Descargar con <a download> y liberar ObjectURL a los 60 s (no 2 s)
  const handleDescargar = () => {
    if (!resultadoListo) return;
    const url = URL.createObjectURL(resultadoListo.blob);
    objectUrlsRef.current.add(url);
    const link = document.createElement("a");
    link.href = url;
    link.download = resultadoListo.nombre;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
      objectUrlsRef.current.delete(url);
    }, 60_000);
  };

  const handleCopiarLinkPanel = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setLinkCopiado(true);
    } catch {
      setLinkCopiado(false);
    }
  };

  const handleSolicitudCierre = (nextOpen: boolean) => {
    if (!nextOpen && fase === "creando") {
      handleCancelarCreacion();
      return;
    }
    onOpenChange(nextOpen);
  };

  const porcentajeAvance =
    avance.total > 0 ? Math.min(100, Math.round((avance.actual / avance.total) * 100)) : 0;

  const textoAvance =
    avance.fase === "fuentes"
      ? "Preparando fuentes..."
      : avance.fase === "dibujo"
        ? "Armando páginas..."
        : `${avance.actual} de ${avance.total} fotos`;

  const colorActivoActual = colorElegido ?? colorTiendaHex;
  const hayEmojiFrase = contieneEmojis(fraseElegida);
  const hayEmojiCampana = contieneEmojis(campanaElegida);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={handleSolicitudCierre}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className="fixed inset-0 z-[200] bg-black/60 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 motion-reduce:animate-none"
        />
        <DialogPrimitive.Content
          data-testid="pdf-export-modal"
          aria-describedby="pdf-dialog-counts"
          onPointerDownOutside={(e) => {
            if (fase === "creando") e.preventDefault();
          }}
          onInteractOutside={(e) => {
            if (fase === "creando") e.preventDefault();
          }}
          onEscapeKeyDown={(e) => {
            if (fase === "creando") {
              e.preventDefault();
              handleCancelarCreacion();
            }
          }}
          className={cn(
            "fixed inset-x-0 bottom-0 sm:inset-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2",
            "z-[201] w-full sm:max-w-lg max-h-[92dvh] flex flex-col overflow-hidden",
            "rounded-t-3xl sm:rounded-2xl border border-border/70 bg-background text-foreground shadow-2xl",
            "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0",
            "data-[state=open]:slide-in-from-bottom-4 sm:data-[state=open]:zoom-in-95 motion-reduce:animate-none",
          )}
        >
          {/* Cabecera fija */}
          <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2.5 sm:px-5 sm:pt-4 sm:pb-3 border-b border-border/70 shrink-0 bg-background">
            <div className="min-w-0">
              <DialogPrimitive.Title className="font-bold text-base leading-tight text-foreground truncate">
                Tu catálogo en PDF
              </DialogPrimitive.Title>
              <DialogPrimitive.Description
                id="pdf-dialog-counts"
                data-testid="pdf-modal-counts"
                className="text-xs text-muted-foreground mt-0.5"
              >
                {datosActivos.totalProductos}{" "}
                {datosActivos.totalProductos === 1 ? "producto" : "productos"} ·{" "}
                {datosActivos.categorias.length}{" "}
                {datosActivos.categorias.length === 1 ? "categoría" : "categorías"}
              </DialogPrimitive.Description>
            </div>
            <button
              type="button"
              aria-label="Cerrar"
              onClick={() => handleSolicitudCierre(false)}
              className="h-11 w-11 shrink-0 rounded-full hover:bg-muted flex items-center justify-center text-foreground transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* ESTADO 1: ELEGIR */}
          {fase === "elegir" && (
            <>
              {/* V2: Vista previa fija arriba — grande cuando Personalizar está cerrado (~192px en 390×844),
                  compacta (~92px) y siempre visible cuando Personalizar está abierto */}
              <div
                className={cn(
                  "shrink-0 flex flex-col items-center px-4 sm:px-5 bg-muted/25 border-b border-border/50 transition-all duration-200 motion-reduce:transition-none",
                  personalizarAbierto ? "py-2" : "py-2.5 sm:py-3",
                )}
              >
                <div
                  data-testid="pdf-preview-container"
                  className={cn(
                    "relative aspect-[9/16] rounded-xl overflow-hidden border border-border shadow-md bg-muted transition-[width] duration-200 motion-reduce:transition-none",
                    personalizarAbierto
                      ? "w-[92px] [@media(max-height:540px)]:w-[64px]"
                      : "w-[132px] [@media(min-height:720px)]:w-[192px] sm:w-[195px]",
                  )}
                >
                  <canvas
                    ref={previewCanvasRef}
                    data-testid="pdf-preview-canvas"
                    aria-label={`Vista previa de portada estilo ${nombreEstilo(estilo)}`}
                    className={cn(
                      "block w-full h-full object-cover transition-opacity duration-150 motion-reduce:transition-none",
                      cargandoPreview ? "opacity-0" : "opacity-100",
                    )}
                  />
                  {cargandoPreview && (
                    <div
                      data-testid="pdf-preview-skeleton"
                      aria-hidden="true"
                      className="absolute inset-0 bg-muted animate-pulse motion-reduce:animate-none"
                    />
                  )}
                </div>
                {!personalizarAbierto && mostrarSugerenciaRubro && (
                  <p
                    data-testid="pdf-style-recommendation"
                    className="mt-1.5 text-[11px] font-medium text-muted-foreground"
                  >
                    {nombreEstilo(datosBase.estiloSugerido)} va con tu rubro
                  </p>
                )}
              </div>

              <div className="flex-1 overflow-y-auto px-4 py-2.5 sm:px-5 sm:py-3 space-y-2.5">
                {/* Fila de 5 estilos con portadas reales (visible cuando Personalizar está plegado) */}
                {!personalizarAbierto && (
                  <div>
                    <div
                      role="radiogroup"
                      aria-label="Estilos de catálogo"
                      className="grid grid-cols-5 gap-1.5 sm:gap-2"
                    >
                      {ESTILOS_LISTA.map((item, idx) => {
                        const seleccionado = estilo === item.id;
                        return (
                          <button
                            key={item.id}
                            ref={(el) => {
                              radioRefs.current[item.id] = el;
                            }}
                            type="button"
                            role="radio"
                            aria-checked={seleccionado}
                            tabIndex={seleccionado ? 0 : -1}
                            data-testid={`pdf-style-${item.id}`}
                            onClick={() => handleSeleccionarEstilo(item.id)}
                            onKeyDown={(e) => handleRadioKeyDown(e, idx)}
                            className={cn(
                              "flex flex-col items-center gap-1 rounded-xl p-1 min-h-[44px] border-2 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              seleccionado
                                ? "border-primary bg-primary/10"
                                : "border-transparent bg-muted/40 hover:bg-muted/70",
                            )}
                          >
                            <div className="w-full aspect-[9/16] rounded-md overflow-hidden bg-muted border border-border/60">
                              <canvas
                                ref={(el) => {
                                  miniCanvasRefs.current[item.id] = el;
                                }}
                                aria-hidden="true"
                                className="block w-full h-full object-cover"
                              />
                            </div>
                            <span
                              className={cn(
                                "text-[11px] leading-tight truncate max-w-full",
                                seleccionado
                                  ? "font-bold text-foreground"
                                  : "font-medium text-muted-foreground",
                              )}
                            >
                              {item.nombre}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Personalizar plegable */}
                <div className="rounded-xl border border-border/70 bg-card">
                  <button
                    type="button"
                    data-testid="pdf-personalizar-toggle"
                    aria-expanded={personalizarAbierto}
                    aria-controls="pdf-personalizar-panel"
                    onClick={() => setPersonalizarAbierto((v) => !v)}
                    className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between text-xs font-semibold text-foreground hover:bg-muted/50 rounded-xl transition-colors motion-reduce:transition-none cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-primary" />
                      {personalizarAbierto ? "Personalizar (ver estilos)" : "Personalizar"}
                    </span>
                    {personalizarAbierto ? (
                      <ChevronUp className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    )}
                  </button>

                  {personalizarAbierto && (
                    <div
                      id="pdf-personalizar-panel"
                      data-testid="pdf-personalizar-panel"
                      className="px-3.5 pb-3.5 pt-2 space-y-3.5 border-t border-border/60"
                    >
                      {/* Color */}
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-foreground">Color</p>
                        <div className="flex flex-wrap items-center gap-2">
                          {opcionesColor.map((hex, i) => {
                            const activo = colorActivoActual.toLowerCase() === hex.toLowerCase();
                            return (
                              <button
                                key={hex}
                                type="button"
                                aria-label={
                                  i === 0 ? `Color de tu tienda (${hex})` : `Color ${hex}`
                                }
                                aria-pressed={activo}
                                data-testid={`pdf-color-${i === 0 ? "store" : hex.slice(1)}`}
                                onClick={() => handleSeleccionarColor(hex)}
                                className={cn(
                                  "h-11 w-11 rounded-full flex items-center justify-center border-2 transition-transform motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                  activo ? "border-foreground scale-105" : "border-border",
                                )}
                                style={{ backgroundColor: hex }}
                              >
                                {activo && (
                                  <Check className="h-4 w-4 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]" />
                                )}
                              </button>
                            );
                          })}
                          <label
                            className="relative h-11 px-3 rounded-full border border-border bg-muted/60 hover:bg-muted text-xs font-medium text-foreground inline-flex items-center gap-1.5 cursor-pointer"
                            data-testid="pdf-color-custom-label"
                          >
                            <span>Otro</span>
                            <input
                              type="color"
                              aria-label="Elegir otro color"
                              data-testid="pdf-color-custom-input"
                              value={colorActivoActual}
                              onChange={(e) => handleSeleccionarColor(e.target.value)}
                              className="sr-only"
                            />
                            <span
                              className="h-4 w-4 rounded-full border border-border/80"
                              style={{ backgroundColor: colorActivoActual }}
                            />
                          </label>
                        </div>
                      </div>

                      {estilo === "revista" && datosActivos.fotoPortada && (
                        <p data-testid="pdf-color-hint" className="text-[11px] text-muted-foreground">
                          En Revista, el color se ve en las páginas de adentro
                        </p>
                      )}

                      {/* Foto de portada (solo productos reales de construirDatosPdf: V5) */}
                      {productosConFoto.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-xs font-semibold text-foreground">Foto de portada</p>
                          <div className="flex items-center gap-2 overflow-x-auto pb-1">
                            {productosConFoto.slice(0, limiteFotosVisibles).map((prod) => {
                              const url = prod.imagen!.trim();
                              const seleccionada =
                                (fotoPortadaElegida ?? datosActivos.fotoPortada) === url;
                              const thumbSrc = getCardImageUrl(url, prod.cardImageExt);
                              return (
                                <button
                                  key={prod.id}
                                  type="button"
                                  aria-label={`Portada: ${prod.nombre}`}
                                  aria-pressed={seleccionada}
                                  data-testid={`pdf-cover-photo-${prod.id}`}
                                  onClick={() => handleSeleccionarFoto(url)}
                                  className={cn(
                                    "shrink-0 h-14 w-14 rounded-lg overflow-hidden border-2 transition-all motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                    seleccionada
                                      ? "border-primary ring-2 ring-primary/30"
                                      : "border-border",
                                  )}
                                >
                                  <img
                                    src={thumbSrc}
                                    alt={prod.nombre}
                                    loading="lazy"
                                    className="h-full w-full object-cover"
                                  />
                                </button>
                              );
                            })}
                            {productosConFoto.length > limiteFotosVisibles && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                data-testid="pdf-cover-more-btn"
                                onClick={() => setLimiteFotosVisibles((n) => n + 12)}
                                className="shrink-0 min-h-[44px] rounded-lg text-xs"
                              >
                                Ver más
                              </Button>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Frase (60) — V4: 16px (text-base) en celular para evitar zoom en iPhone */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <label htmlFor="pdf-frase-input" className="font-semibold text-foreground">
                            Frase de portada
                          </label>
                          <span className="text-muted-foreground tabular-nums">
                            {fraseElegida.length}/{MAX_FRASE_PDF}
                          </span>
                        </div>
                        <input
                          id="pdf-frase-input"
                          data-testid="pdf-frase-input"
                          type="text"
                          maxLength={MAX_FRASE_PDF}
                          value={fraseElegida}
                          onChange={(e) => handleCambiarFrase(e.target.value)}
                          placeholder={datosBase.frase ?? "Ej. Moda que te acompaña cada día"}
                          className="w-full min-h-[44px] rounded-lg border border-input bg-background px-3 text-base sm:text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                        {hayEmojiFrase && (
                          <p
                            data-testid="pdf-emoji-notice-frase"
                            className="text-[11px] text-amber-600 dark:text-amber-400"
                          >
                            Los emojis no salen en el PDF
                          </p>
                        )}
                      </div>

                      {/* Texto de arriba (24) — V4: 16px (text-base) en celular para evitar zoom en iPhone */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <label
                            htmlFor="pdf-campana-input"
                            className="font-semibold text-foreground"
                          >
                            Texto de arriba
                          </label>
                          <span className="text-muted-foreground tabular-nums">
                            {campanaElegida.length}/{MAX_CAMPANA_PDF}
                          </span>
                        </div>
                        <input
                          id="pdf-campana-input"
                          data-testid="pdf-campana-input"
                          type="text"
                          maxLength={MAX_CAMPANA_PDF}
                          value={campanaElegida}
                          onChange={(e) => handleCambiarCampana(e.target.value)}
                          placeholder={campanaDefault}
                          className="w-full min-h-[44px] rounded-lg border border-input bg-background px-3 text-base sm:text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                        {hayEmojiCampana && (
                          <p
                            data-testid="pdf-emoji-notice-campana"
                            className="text-[11px] text-amber-600 dark:text-amber-400"
                          >
                            Los emojis no salen en el PDF
                          </p>
                        )}
                      </div>

                      {/* Volver a lo de mi tienda */}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        data-testid="pdf-reset-prefs-btn"
                        onClick={handleRestablecerTienda}
                        className="w-full min-h-[44px] text-xs text-muted-foreground hover:text-foreground gap-1.5"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Volver a lo de mi tienda
                      </Button>
                    </div>
                  )}
                </div>
              </div>

              {/* Pie fijo abajo */}
              <div
                data-testid="pdf-download-footer"
                className="shrink-0 border-t border-border/70 bg-background/95 backdrop-blur px-4 py-2.5 sm:px-5 sm:py-3"
              >
                <Button
                  type="button"
                  data-testid="pdf-generate-btn"
                  disabled={datosActivos.totalProductos === 0}
                  onClick={() => void iniciarGeneracion()}
                  className="w-full min-h-[44px] h-11 rounded-full bg-primary hover:bg-primary/90 text-dizi-ink text-sm font-bold gap-2 shadow-md cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  Crear PDF
                </Button>
              </div>
            </>
          )}

          {/* ESTADO 2: CREANDO — V3: reutiliza la portada ya dibujada */}
          {fase === "creando" && (
            <div
              data-testid="pdf-state-creando"
              className="flex-1 overflow-y-auto px-5 py-5 flex flex-col items-center justify-center text-center space-y-4"
            >
              {previewSnapshotUrl ? (
                <div className="rounded-2xl bg-muted/40 p-3 border border-border/50">
                  <img
                    src={previewSnapshotUrl}
                    alt={`Portada estilo ${nombreEstilo(estilo)}`}
                    data-testid="pdf-creating-cover"
                    className="w-[126px] [@media(min-height:720px)]:w-[162px] aspect-[9/16] rounded-xl object-cover border border-border/70 shadow-md"
                  />
                </div>
              ) : (
                <div className="h-12 w-12 rounded-2xl bg-primary/15 text-primary flex items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin motion-reduce:animate-none" />
                </div>
              )}

              <div className="space-y-1 w-full max-w-xs" role="status" aria-live="polite">
                <p className="font-bold text-base text-foreground">Creando tu PDF</p>
                <p data-testid="pdf-progress-text" className="text-xs text-muted-foreground">
                  {textoAvance}
                </p>
              </div>

              <div
                role="progressbar"
                aria-valuenow={porcentajeAvance}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Progreso de creación del PDF"
                className="w-full max-w-xs h-2.5 rounded-full bg-muted overflow-hidden"
              >
                <div
                  className="h-full bg-primary transition-all duration-200 motion-reduce:transition-none"
                  style={{ width: `${porcentajeAvance}%` }}
                />
              </div>

              <Button
                type="button"
                variant="outline"
                disabled={!cancelarListo}
                data-testid="pdf-cancel-btn"
                onClick={handleCancelarCreacion}
                className="w-full max-w-xs min-h-[44px] rounded-full"
              >
                Cancelar
              </Button>
            </div>
          )}

          {/* ESTADO 3: FALTAN FOTOS */}
          {fase === "faltan" && resultadoPendiente && (
            <div
              data-testid="pdf-state-faltan"
              className="flex-1 overflow-y-auto px-5 py-6 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 shrink-0 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-bold text-base text-foreground">
                    {resultadoPendiente.fotosFallidas.length === 1
                      ? "Falta 1 foto"
                      : `Faltan ${resultadoPendiente.fotosFallidas.length} fotos`}
                  </h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    No pudimos descargar algunas imágenes por la conexión. Puedes reintentar solo
                    las que faltan o crear el PDF así.
                  </p>
                </div>
              </div>

              <ul
                data-testid="pdf-missing-list"
                className="rounded-xl border border-border/70 bg-muted/40 p-3.5 space-y-1.5 text-xs text-foreground"
              >
                {resultadoPendiente.fotosFallidas.slice(0, 5).map((f) => (
                  <li key={`${f.id}-${f.url}`} className="truncate">
                    • {f.nombre}
                  </li>
                ))}
                {resultadoPendiente.fotosFallidas.length > 5 && (
                  <li className="font-semibold text-muted-foreground pt-0.5">
                    y {resultadoPendiente.fotosFallidas.length - 5} más
                  </li>
                )}
              </ul>

              <div className="flex flex-col gap-2 pt-1">
                <Button
                  type="button"
                  data-testid="pdf-retry-missing-btn"
                  onClick={() => void iniciarGeneracion()}
                  className="w-full min-h-[44px] h-11 rounded-full bg-primary hover:bg-primary/90 text-dizi-ink font-bold gap-2"
                >
                  <RefreshCw className="h-4 w-4" />
                  Reintentar
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  data-testid="pdf-create-anyway-btn"
                  onClick={handleCrearIgual}
                  className="w-full min-h-[44px] h-11 rounded-full font-semibold"
                >
                  Crear igual
                </Button>
              </div>
            </div>
          )}

          {/* ESTADO 4: LISTO — V3: muestra la portada elegida (~200px en 390×844, compacta en 360×640) */}
          {fase === "listo" && resultadoListo && (
            <div
              data-testid="pdf-state-listo"
              className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5 text-center"
            >
              <div className="space-y-0.5">
                <h3 className="font-bold text-base sm:text-lg text-foreground">
                  Tu catálogo está listo
                </h3>
                <p data-testid="pdf-ready-meta" className="text-xs text-muted-foreground">
                  {resultadoListo.paginas}{" "}
                  {resultadoListo.paginas === 1 ? "página" : "páginas"} ·{" "}
                  {formatearPesoBytes(resultadoListo.blob.size)}
                </p>
              </div>

              {previewSnapshotUrl ? (
                <div className="flex justify-center">
                  <div className="rounded-2xl bg-muted/40 p-2.5 border border-border/50">
                    <img
                      src={previewSnapshotUrl}
                      alt={`Portada de tu catálogo estilo ${nombreEstilo(estilo)}`}
                      data-testid="pdf-ready-cover"
                      className="w-[108px] [@media(min-height:720px)]:w-[198px] sm:w-[190px] aspect-[9/16] rounded-xl object-cover border border-border/70 shadow-lg"
                    />
                  </div>
                </div>
              ) : (
                <div className="mx-auto h-12 w-12 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Check className="h-6 w-6" />
                </div>
              )}

              {esInAppSinCompartir && (
                <div
                  data-testid="pdf-inapp-notice"
                  className="rounded-xl border border-amber-300/70 bg-amber-50 dark:bg-amber-950/30 p-3 text-left space-y-2"
                >
                  <p className="text-xs font-medium text-amber-900 dark:text-amber-200 flex items-start gap-2">
                    <ExternalLink className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>Para guardar tu PDF, abre DIZI en Chrome o Safari</span>
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="pdf-copy-panel-link-btn"
                    onClick={() => void handleCopiarLinkPanel()}
                    className="w-full min-h-[44px] rounded-full text-xs font-semibold gap-1.5"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {linkCopiado ? "¡Link copiado!" : "Copiar link del panel"}
                  </Button>
                </div>
              )}

              {avisoCompartir && (
                <p
                  data-testid="pdf-share-error-notice"
                  role="alert"
                  className="text-xs text-amber-700 dark:text-amber-300"
                >
                  {avisoCompartir}
                </p>
              )}

              <div className="flex flex-col gap-2">
                {puedeCompartir ? (
                  <>
                    <Button
                      type="button"
                      data-testid="pdf-share-btn"
                      onClick={handleCompartir}
                      className="w-full min-h-[44px] h-11 rounded-full bg-primary hover:bg-primary/90 text-dizi-ink font-bold gap-2"
                    >
                      <Share2 className="h-4 w-4" />
                      Compartir
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      data-testid="pdf-download-btn"
                      onClick={handleDescargar}
                      className="w-full min-h-[44px] h-11 rounded-full font-semibold gap-2"
                    >
                      <Download className="h-4 w-4" />
                      Descargar
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    data-testid="pdf-download-btn"
                    onClick={handleDescargar}
                    className="w-full min-h-[44px] h-11 rounded-full bg-primary hover:bg-primary/90 text-dizi-ink font-bold gap-2"
                  >
                    <Download className="h-4 w-4" />
                    Descargar
                  </Button>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  data-testid="pdf-change-style-btn"
                  onClick={() => setFase("elegir")}
                  className="w-full min-h-[44px] rounded-full text-xs text-muted-foreground hover:text-foreground"
                >
                  Cambiar estilo
                </Button>
              </div>
            </div>
          )}

          {/* ESTADO 5: ERROR */}
          {fase === "error" && (
            <div
              data-testid="pdf-state-error"
              className="flex-1 px-5 py-7 text-center space-y-4"
              role="alert"
            >
              <div className="mx-auto h-12 w-12 rounded-2xl bg-destructive/15 text-destructive flex items-center justify-center">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h3 className="font-bold text-base text-foreground">No pudimos crear tu PDF</h3>
                <p className="text-xs text-muted-foreground max-w-xs mx-auto leading-relaxed">
                  {errorMensaje}
                </p>
              </div>
              <div className="flex flex-col gap-2 pt-1">
                {errorEsChunk ? (
                  <Button
                    type="button"
                    data-testid="pdf-reload-btn"
                    onClick={() => window.location.reload()}
                    className="w-full min-h-[44px] h-11 rounded-full bg-primary hover:bg-primary/90 text-dizi-ink font-bold gap-2"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Recargar página
                  </Button>
                ) : (
                  <Button
                    type="button"
                    data-testid="pdf-retry-error-btn"
                    onClick={() => void iniciarGeneracion()}
                    className="w-full min-h-[44px] h-11 rounded-full bg-primary hover:bg-primary/90 text-dizi-ink font-bold gap-2"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Intentar de nuevo
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  data-testid="pdf-error-back-btn"
                  onClick={() => setFase("elegir")}
                  className="w-full min-h-[44px] rounded-full text-xs text-muted-foreground"
                >
                  Cambiar estilo
                </Button>
              </div>
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export default PdfCatalogoDialog;
