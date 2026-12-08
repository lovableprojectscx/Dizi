import { createFileRoute, Link } from "@tanstack/react-router";
import { useApp } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PanelHero } from "@/components/admin/PanelHero";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { classifySaveError } from "@/lib/save-errors";
import {
  buildMailtoHref,
  buildTelHref,
  diasHabilesTranscurridos,
  formatDiasHabilesBadge,
  formatReclamacionFechaLima,
  formatReclamacionNumber,
  isReclamacionRowDirty,
  MANUAL_REPLY_NOTICE,
  type ReclamacionEstado,
} from "@/lib/reclamaciones-panel-state";
import {
  ClipboardList,
  ChevronDown,
  ChevronUp,
  Clock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  Phone,
  Mail,
  Scale,
  Calendar,
} from "lucide-react";

/**
 * @file admin.reclamaciones.tsx
 * @description Módulo de gestión del Libro de Reclamaciones virtual (/admin/reclamaciones - F67 Parte 2).
 * Permite al comercio revisar, responder y archivar reclamos y quejas registrados por los consumidores,
 * emitiendo respuestas formales dentro de los plazos legales establecidos por INDECOPI (Perú).
 */

export const Route = createFileRoute("/admin/reclamaciones")({
  component: ReclamacionesPage,
});

/* ── Tipos ─────────────────────────────────────────────────── */
interface Reclamacion {
  id: string;
  numero_correlativo: number;
  fecha: string;
  estado: ReclamacionEstado;
  fecha_respuesta: string | null;
  respuesta_proveedor: string | null;
  // Sección A
  empresa_nombre: string;
  empresa_ruc: string | null;
  // Sección B
  consumidor_nombre: string;
  consumidor_tipo_doc: string;
  consumidor_num_doc: string;
  consumidor_domicilio: string | null;
  consumidor_telefono: string | null;
  consumidor_email: string | null;
  es_menor_edad: boolean;
  tutor_nombre: string | null;
  tutor_num_doc: string | null;
  // Sección C
  bien_descripcion: string | null;
  bien_monto: number | null;
  // Sección D
  tipo: "queja" | "reclamo";
  descripcion: string;
  pedido_consumidor: string | null;
}

/* ── Helpers UI ────────────────────────────────────────────── */
const ESTADO_CONFIG: Record<
  ReclamacionEstado,
  { label: string; color: string; icon: typeof Clock }
> = {
  pendiente: {
    label: "Pendiente",
    color: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
    icon: Clock,
  },
  en_revision: {
    label: "En revisión",
    color: "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300",
    icon: AlertCircle,
  },
  resuelto: {
    label: "Resuelto",
    color: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
    icon: CheckCircle2,
  },
};

/* ── Componente fila ───────────────────────────────────────── */
function ReclamacionRow({
  rec,
  onUpdate,
  onDirtyChange,
}: {
  rec: Reclamacion;
  onUpdate: () => void;
  onDirtyChange: (id: string, dirty: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [estado, setEstado] = useState<ReclamacionEstado>(rec.estado);
  const [respuesta, setRespuesta] = useState(rec.respuesta_proveedor ?? "");
  const [respuestaError, setRespuestaError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Resincronizar borrador cuando el registro guardado cambia desde servidor
  useEffect(() => {
    setEstado(rec.estado);
    setRespuesta(rec.respuesta_proveedor ?? "");
    setRespuestaError(null);
  }, [rec.id, rec.estado, rec.respuesta_proveedor]);

  const isDirty = isReclamacionRowDirty(rec.estado, rec.respuesta_proveedor, estado, respuesta);

  useEffect(() => {
    onDirtyChange(rec.id, isDirty);
    return () => {
      onDirtyChange(rec.id, false);
    };
  }, [rec.id, isDirty, onDirtyChange]);

  // El badge superior SIEMPRE refleja el estado guardado en servidor (`rec.estado`), no el borrador local
  const savedCfg = ESTADO_CONFIG[rec.estado];
  const SavedIcon = savedCfg.icon;
  const diasTranscurridos = diasHabilesTranscurridos(rec.fecha);
  const plazoBadge = formatDiasHabilesBadge(diasTranscurridos, rec.estado);
  const vencido = Boolean(plazoBadge?.vencido);
  const numFmt = formatReclamacionNumber(rec.numero_correlativo, rec.fecha);
  const fechaRegistroFmt = formatReclamacionFechaLima(rec.fecha);
  const fechaRespuestaFmt = rec.fecha_respuesta
    ? formatReclamacionFechaLima(rec.fecha_respuesta)
    : null;

  const handleGuardar = async () => {
    if (saving) return;

    if (estado === "resuelto" && !respuesta.trim()) {
      setRespuestaError("Escribe una respuesta al consumidor antes de marcar como Resuelto.");
      toast.error("Escribe una respuesta al consumidor antes de marcar como Resuelto.");
      return;
    }

    setRespuestaError(null);
    setSaving(true);
    try {
      const { error } = await supabase
        .from("reclamaciones")
        .update({
          estado,
          respuesta_proveedor: respuesta.trim() || null,
          fecha_respuesta: estado === "resuelto" ? new Date().toISOString() : null,
        })
        .eq("id", rec.id);
      if (error) throw error;
      toast.success("Reclamación actualizada");
      onDirtyChange(rec.id, false);
      onUpdate();
    } catch (err: unknown) {
      toast.error(classifySaveError(err, { context: "store" }).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-testid={`reclamacion-row-${rec.id}`}
      className={`rounded-2xl border overflow-hidden transition-all bg-card ${
        open ? "shadow-md" : "shadow-xs"
      } ${vencido ? "border-red-300 dark:border-red-900/70" : "border-border"}`}
    >
      {/* Cabecera */}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="w-full text-left px-4 py-3.5 flex flex-wrap items-center gap-x-3 gap-y-2 hover:bg-muted/25 transition-colors cursor-pointer"
      >
        {/* Número y tipo */}
        <div className="shrink-0 min-w-[116px]">
          <p data-testid={`reclamacion-num-${rec.id}`} className="font-black text-sm text-foreground">
            {numFmt}
          </p>
          <p className="text-[11px] text-muted-foreground capitalize">{rec.tipo}</p>
        </div>

        {/* Consumidor + fecha visible también en celular */}
        <div className="flex-1 min-w-[160px] space-y-0.5">
          <p className="font-semibold text-sm text-foreground truncate">{rec.consumidor_nombre}</p>
          <p className="text-[11px] text-muted-foreground">
            {rec.consumidor_tipo_doc}: {rec.consumidor_num_doc}
          </p>
          <p
            data-testid={`reclamacion-fecha-${rec.id}`}
            className="text-[11px] text-muted-foreground flex items-center gap-1"
          >
            <Calendar className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
            <span>{fechaRegistroFmt}</span>
          </p>
        </div>

        {/* Estado guardado + indicador Sin guardar + plazo en días hábiles */}
        <div className="shrink-0 flex flex-wrap items-center gap-1.5">
          {plazoBadge && (
            <span
              data-testid={`reclamacion-plazo-${rec.id}`}
              className={`text-[11px] px-2 py-0.5 rounded-full ${
                plazoBadge.vencido
                  ? "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300 font-bold"
                  : "text-muted-foreground bg-muted/60 font-medium"
              }`}
            >
              {plazoBadge.text}
            </span>
          )}
          <span
            data-testid={`reclamacion-status-badge-${rec.id}`}
            className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full ${savedCfg.color}`}
          >
            <SavedIcon className="h-3 w-3" aria-hidden="true" />
            {savedCfg.label}
          </span>
          {isDirty && (
            <span
              data-testid={`reclamacion-unsaved-badge-${rec.id}`}
              className="inline-flex items-center text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-200 border border-amber-300/70"
            >
              Sin guardar
            </span>
          )}
        </div>

        {open ? (
          <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0 ml-auto" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0 ml-auto" aria-hidden="true" />
        )}
      </button>

      {/* Detalle expandible */}
      {open && (
        <div className="border-t bg-muted/20 px-4 py-4 space-y-4">
          {/* Fechas del reclamo (siempre visibles en móvil y PC) */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground rounded-xl bg-background border px-3 py-2">
            <span data-testid={`reclamacion-detail-fecha-${rec.id}`}>
              <strong className="text-foreground">Registrado:</strong> {fechaRegistroFmt}
            </span>
            {fechaRespuestaFmt && (
              <span data-testid={`reclamacion-fecha-respuesta-${rec.id}`}>
                <strong className="text-foreground">Respondido:</strong> {fechaRespuestaFmt}
              </span>
            )}
          </div>

          {/* Grid de datos */}
          <div className="grid sm:grid-cols-2 gap-4 text-sm">
            {/* Sección B */}
            <div className="space-y-1.5">
              <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                B. Consumidor
              </p>
              <p className="font-bold text-foreground">{rec.consumidor_nombre}</p>
              <p className="text-muted-foreground text-xs">
                {rec.consumidor_tipo_doc}: {rec.consumidor_num_doc}
              </p>
              {rec.consumidor_domicilio && (
                <p className="text-xs text-foreground">{rec.consumidor_domicilio}</p>
              )}

              {/* Contacto tocable (tel: y mailto:) */}
              <div className="flex flex-col items-start gap-1 pt-1">
                {rec.consumidor_telefono && (
                  <a
                    href={buildTelHref(rec.consumidor_telefono)}
                    data-testid={`reclamacion-tel-link-${rec.id}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline min-h-[44px] py-1"
                  >
                    <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{rec.consumidor_telefono}</span>
                  </a>
                )}
                {rec.consumidor_email && (
                  <a
                    href={buildMailtoHref(rec.consumidor_email, numFmt)}
                    data-testid={`reclamacion-email-link-${rec.id}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline min-h-[44px] py-1 break-all"
                  >
                    <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{rec.consumidor_email}</span>
                  </a>
                )}
              </div>

              {rec.es_menor_edad && (
                <p className="text-xs text-amber-800 dark:text-amber-300 font-semibold">
                  Menor de edad — Tutor: {rec.tutor_nombre} ({rec.tutor_num_doc})
                </p>
              )}
            </div>

            {/* Sección C */}
            <div className="space-y-1">
              <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                C. Bien o Servicio
              </p>
              {rec.bien_descripcion ? (
                <p className="text-xs text-foreground">{rec.bien_descripcion}</p>
              ) : (
                <p className="text-xs text-muted-foreground">No especificado</p>
              )}
              {rec.bien_monto !== null && rec.bien_monto !== undefined && (
                <p className="text-xs font-semibold text-foreground">
                  S/ {Number(rec.bien_monto).toFixed(2)}
                </p>
              )}
            </div>
          </div>

          {/* Sección D */}
          <div className="space-y-2">
            <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              D. Detalle — <span className="capitalize">{rec.tipo}</span>
            </p>
            <div className="rounded-xl bg-background border p-3 text-sm leading-relaxed text-foreground">
              {rec.descripcion}
            </div>
            {rec.pedido_consumidor && (
              <>
                <p className="text-[11px] font-bold text-muted-foreground">
                  Pedido del consumidor:
                </p>
                <div className="rounded-xl bg-background border p-3 text-sm leading-relaxed text-foreground">
                  {rec.pedido_consumidor}
                </div>
              </>
            )}
          </div>

          {/* Aviso legal de plazo */}
          {vencido && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 px-3 py-2.5 text-xs text-red-700 dark:text-red-300 font-medium">
              Han transcurrido <strong>{diasTranscurridos} días hábiles</strong> desde la
              presentación. El plazo legal de 15 días hábiles (Ley N° 31435 / DS N° 101-2022-PCM) ha
              vencido. Responde de inmediato para evitar una denuncia ante INDECOPI.
            </div>
          )}
          {!vencido && rec.estado !== "resuelto" && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              Tiempo transcurrido: <strong>{diasTranscurridos} de 15 días hábiles</strong>. Plazo
              legal conforme al DS N° 101-2022-PCM.
            </div>
          )}

          {/* Panel de respuesta */}
          <div className="space-y-3 pt-2 border-t">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-foreground">
                Registrar respuesta / actualizar estado
              </p>
              {isDirty && (
                <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
                  Tienes cambios sin guardar
                </span>
              )}
            </div>

            <div className="flex gap-2 flex-wrap">
              {(["pendiente", "en_revision", "resuelto"] as const).map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => {
                    setEstado(e);
                    if (e !== "resuelto") setRespuestaError(null);
                  }}
                  className={`min-h-[44px] text-xs font-semibold px-3.5 py-2 rounded-full border transition cursor-pointer ${
                    estado === e
                      ? `${ESTADO_CONFIG[e].color} border-current`
                      : "border-border text-muted-foreground hover:border-primary"
                  }`}
                >
                  {ESTADO_CONFIG[e].label}
                </button>
              ))}
            </div>

            <textarea
              value={respuesta}
              onChange={(e) => {
                setRespuesta(e.target.value);
                if (e.target.value.trim()) setRespuestaError(null);
              }}
              placeholder="Escribe aquí la respuesta al consumidor (obligatoria al resolver)..."
              rows={3}
              aria-invalid={Boolean(respuestaError)}
              className={`w-full rounded-xl border px-3 py-2.5 text-base sm:text-sm resize-none outline-none focus:ring-2 focus:ring-primary bg-background ${
                respuestaError ? "border-red-500 focus:ring-red-500" : ""
              }`}
            />

            {respuestaError && (
              <p role="alert" className="text-xs font-medium text-red-600 flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {respuestaError}
              </p>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <Button
                type="button"
                onClick={handleGuardar}
                disabled={saving}
                className="min-h-[44px] font-bold bg-primary hover:bg-primary/90 text-dizi-ink w-full sm:w-auto"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                    Guardando...
                  </>
                ) : (
                  "Guardar"
                )}
              </Button>
              <p
                data-testid={`reclamacion-manual-notice-${rec.id}`}
                className="text-xs text-muted-foreground leading-snug"
              >
                {MANUAL_REPLY_NOTICE}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Página principal ──────────────────────────────────────── */
function ReclamacionesPage() {
  const id = useApp((s) => s.currentStoreId);
  const store = useApp((s) => s.stores.find((st) => st.id === id) ?? s.stores[0]);

  const [reclamaciones, setReclamaciones] = useState<Reclamacion[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [legalOpen, setLegalOpen] = useState(false);
  const [filtroEstado, setFiltroEstado] = useState<"todos" | ReclamacionEstado>("todos");
  const [filtroTipo, setFiltroTipo] = useState<"todos" | "queja" | "reclamo">("todos");
  const [dirtyRowIds, setDirtyRowIds] = useState<Record<string, boolean>>({});

  const handleRowDirtyChange = useCallback((rowId: string, dirty: boolean) => {
    setDirtyRowIds((prev) => {
      const current = Boolean(prev[rowId]);
      if (current === dirty) return prev;
      const next = { ...prev };
      if (dirty) {
        next[rowId] = true;
      } else {
        delete next[rowId];
      }
      return next;
    });
  }, []);

  const hasUnsavedChanges = Object.keys(dirtyRowIds).length > 0;
  const { unsavedDialog } = useUnsavedChangesGuard({ isDirty: hasUnsavedChanges });

  const formatLoadError = (err: unknown): string => {
    const classified = classifySaveError(err, { context: "load" });
    return classified.kind === "unknown"
      ? "No se pudieron cargar las reclamaciones. Intenta de nuevo."
      : classified.message;
  };

  const fetchReclamaciones = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const { data, error } = await supabase
        .from("reclamaciones")
        .select("*")
        .eq("tenant_id", id)
        .order("fecha", { ascending: false });
      if (error) {
        setLoadError(formatLoadError(error));
      } else {
        setReclamaciones((data ?? []) as Reclamacion[]);
      }
    } catch (err: unknown) {
      setLoadError(formatLoadError(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchReclamaciones();
  }, [fetchReclamaciones]);

  if (!store) {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="reclamaciones-loading-state"
        className="max-w-4xl w-full mx-auto px-2 sm:px-4 py-12 flex flex-col items-center justify-center gap-3 text-muted-foreground"
      >
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
        <p className="text-sm font-medium">Cargando Libro de Reclamaciones...</p>
      </div>
    );
  }

  const filtered = reclamaciones
    .filter((r) => filtroEstado === "todos" || r.estado === filtroEstado)
    .filter((r) => filtroTipo === "todos" || r.tipo === filtroTipo);

  const pendientes = reclamaciones.filter((r) => r.estado === "pendiente").length;
  const enRevision = reclamaciones.filter((r) => r.estado === "en_revision").length;
  const resueltos = reclamaciones.filter((r) => r.estado === "resuelto").length;
  const vencidos = reclamaciones.filter(
    (r) => diasHabilesTranscurridos(r.fecha) > 15 && r.estado !== "resuelto",
  ).length;

  if (!store.libroReclamacionesActivo) {
    return (
      <div className="max-w-4xl w-full mx-auto px-2 sm:px-4 pb-24 lg:pb-12 space-y-5">
        <PanelHero
          title="Libro de Reclamaciones"
          subtitle="Gestiona quejas y reclamos de tus clientes conforme a Ley N° 29571 y DS N° 101-2022-PCM."
        />
        <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/20 p-5 text-sm text-amber-900 dark:text-amber-200 space-y-2">
          <p className="font-bold">El Libro de Reclamaciones no está activo en tu catálogo.</p>
          <p>
            Ve a{" "}
            <Link
              to="/admin/configuracion"
              data-testid="reclamaciones-go-config-link"
              className="underline font-semibold"
            >
              Configuración
            </Link>{" "}
            y activa el Libro de Reclamaciones para comenzar a recibir y gestionar quejas y reclamos
            de tus clientes, cumpliendo con la Ley N° 29571 y el DS N° 101-2022-PCM.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-4xl w-full mx-auto px-2 sm:px-4 pb-24 lg:pb-12">
      {/* Cabecera estándar F54/F67 */}
      <PanelHero
        title="Libro de Reclamaciones"
        subtitle="Revisa y responde las quejas y reclamos de tus clientes dentro del plazo legal de 15 días hábiles."
        badge={hasUnsavedChanges ? "Cambios sin guardar" : "Ley N° 29571 · DS N° 101-2022-PCM"}
        action={
          <Button
            type="button"
            variant="outline"
            onClick={fetchReclamaciones}
            disabled={loading}
            className="min-h-[44px] w-full sm:w-auto bg-dizi-cream/10 hover:bg-dizi-cream/20 text-dizi-cream border-dizi-cream/30 font-semibold"
          >
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Actualizar
          </Button>
        }
      />

      {/* Estado de error de carga (nunca mostrar 0 reclamaciones si falló la consulta) */}
      {!loading && loadError ? (
        <div
          role="alert"
          data-testid="reclamaciones-load-error"
          className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/20 p-5 text-center space-y-3"
        >
          <AlertCircle className="h-8 w-8 mx-auto text-red-600 dark:text-red-400" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-red-800 dark:text-red-200">
              Error al cargar el Libro de Reclamaciones
            </p>
            <p className="text-xs text-red-700 dark:text-red-300">{loadError}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={fetchReclamaciones}
            className="min-h-[44px] font-semibold"
          >
            <RefreshCw className="h-4 w-4 mr-1.5" />
            Reintentar
          </Button>
        </div>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: "Total", value: reclamaciones.length, color: "text-foreground" },
              { label: "Pendientes", value: pendientes, color: "text-amber-600 dark:text-amber-400" },
              { label: "En revisión", value: enRevision, color: "text-blue-600 dark:text-blue-400" },
              { label: "Resueltos", value: resueltos, color: "text-emerald-600 dark:text-emerald-400" },
            ].map((k) => (
              <div key={k.label} className="rounded-2xl border bg-card p-3.5 text-center shadow-xs">
                <p className={`text-2xl font-black ${k.color}`}>{k.value}</p>
                <p className="text-xs text-muted-foreground">{k.label}</p>
              </div>
            ))}
          </div>

          {/* Alerta vencidos */}
          {vencidos > 0 && (
            <div className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300 font-semibold flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {vencidos} reclamación{vencidos > 1 ? "es" : ""} con plazo legal vencido (más de 15
              días hábiles sin respuesta). Responde a la brevedad para evitar denuncias ante
              INDECOPI.
            </div>
          )}

          {/* Marco legal plegable (cerrado por defecto; texto legal intacto) */}
          <div className="rounded-2xl border border-primary/20 bg-primary/5 overflow-hidden">
            <button
              type="button"
              data-testid="toggle-legal-obligations"
              aria-expanded={legalOpen}
              onClick={() => setLegalOpen((prev) => !prev)}
              className="w-full min-h-[44px] px-4 py-3 flex items-center justify-between gap-3 text-left text-xs font-bold text-foreground hover:bg-primary/10 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                <span>Ver obligaciones legales (15 días hábiles)</span>
              </span>
              {legalOpen ? (
                <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
              )}
            </button>
            {legalOpen && (
              <div
                data-testid="legal-obligations-content"
                className="px-4 pb-3.5 pt-1 border-t border-primary/15 text-xs text-muted-foreground space-y-1"
              >
                <p className="font-bold text-foreground">Obligaciones legales del proveedor</p>
                <p>
                  · Plazo máximo de respuesta: <strong>15 días hábiles improrrogables</strong> (Ley
                  N° 31435 / DS N° 101-2022-PCM).
                </p>
                <p>
                  · Conservar las hojas de reclamación por un mínimo de <strong>2 años</strong>{" "}
                  (Art. 9° DS N° 011-2011-PCM).
                </p>
                <p>
                  · Remitir las hojas a INDECOPI cuando sea requerido, en el plazo indicado en el
                  requerimiento.
                </p>
                <p>
                  · El incumplimiento constituye infracción sancionable con multa de hasta 450 UIT
                  (Art. 158° Ley N° 29571).
                </p>
              </div>
            )}
          </div>

          {/* Filtros separados en dos grupos limpios (sin divisor roto en 375 px) */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por estado">
              {(["todos", "pendiente", "en_revision", "resuelto"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFiltroEstado(f)}
                  className={`min-h-[40px] text-xs font-semibold px-3.5 py-1.5 rounded-full border transition cursor-pointer ${
                    filtroEstado === f
                      ? "bg-primary text-dizi-ink border-primary"
                      : "border-border text-muted-foreground hover:border-primary bg-card"
                  }`}
                >
                  {f === "todos" ? "Todos" : ESTADO_CONFIG[f].label}
                  {f !== "todos" && (
                    <span className="ml-1 opacity-70">
                      ({reclamaciones.filter((r) => r.estado === f).length})
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por tipo">
              {(["todos", "reclamo", "queja"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFiltroTipo(f)}
                  className={`min-h-[40px] text-xs font-semibold px-3.5 py-1.5 rounded-full border transition cursor-pointer ${
                    filtroTipo === f
                      ? "bg-foreground text-background border-foreground"
                      : "border-border text-muted-foreground hover:border-primary bg-card"
                  }`}
                >
                  {f === "todos" ? "Todos los tipos" : f.charAt(0).toUpperCase() + f.slice(1) + "s"}
                </button>
              ))}
            </div>
          </div>

          {/* Lista */}
          {loading ? (
            <div className="text-center py-12">
              <Loader2 className="h-6 w-6 animate-spin mx-auto text-primary" />
              <p className="text-sm text-muted-foreground mt-2">Cargando reclamaciones...</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed bg-muted/10 text-center py-12 px-4 text-muted-foreground">
              <ClipboardList className="h-8 w-8 mx-auto mb-2 opacity-30" aria-hidden="true" />
              <p className="text-sm">
                No hay reclamaciones{" "}
                {filtroEstado !== "todos"
                  ? `con estado "${ESTADO_CONFIG[filtroEstado].label}"`
                  : "registradas"}
                .
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((r) => (
                <ReclamacionRow
                  key={r.id}
                  rec={r}
                  onUpdate={fetchReclamaciones}
                  onDirtyChange={handleRowDirtyChange}
                />
              ))}
            </div>
          )}

          {/* Nota de archivo */}
          {resueltos > 0 && (
            <p className="text-[11px] text-muted-foreground text-center">
              Los registros resueltos deben conservarse por mínimo 2 años conforme al Art. 9° del DS
              N° 011-2011-PCM.
            </p>
          )}
        </>
      )}

      {unsavedDialog}
    </div>
  );
}
