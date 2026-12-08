/**
 * @file ayuda-content.ts
 * @description Contenido estructurado y buscador en cliente del Centro de Ayuda (/ayuda y /admin/ayuda).
 * Fuente única de verdad: lee los 9 diseños activos desde `DESIGN_STRUCTURES` (`design-catalog.ts`),
 * precios y gracia desde `PLANS` / `GRACE_DAYS` (`types.ts`) y textos de pago desde `plan-panel-state.ts`.
 * Sin librerías externas.
 */

import { DESIGN_STRUCTURES, type DesignSpec } from "./design-catalog";
import { INCLUDED_SETUP_HELP_TEXT, PAYMENT_INFO_TEXT } from "./plan-panel-state";
import { GRACE_DAYS, PLANS } from "./types";

export type AyudaIconName =
  | "rocket"
  | "package"
  | "image"
  | "palette"
  | "link"
  | "megaphone"
  | "users"
  | "settings"
  | "share"
  | "star"
  | "wrench";

export interface AyudaDesignGuideRow {
  id: string;
  nombre: string;
  rubroSugerido: string;
  proporcionLabel: string;
  medidaSugerida: string;
  flexible: boolean;
}

export interface AyudaItem {
  id: string;
  question: string;
  paragraphs: string[];
  steps?: string[];
  tip?: string;
  warn?: string;
  keywords: string[];
  showDesignsTable?: boolean;
  linkToTerminos?: boolean;
}

export interface AyudaChapterData {
  id: string;
  icon: AyudaIconName;
  title: string;
  subtitle: string;
  items: AyudaItem[];
}

export interface AyudaQuickFaq {
  id: string;
  label: string;
  chapterId: string;
  itemId: string;
}

export interface FilteredAyudaChapter {
  chapter: AyudaChapterData;
  matchedItems: AyudaItem[];
}

export interface AyudaSearchResult {
  query: string;
  tokens: string[];
  chapters: FilteredAyudaChapter[];
  totalMatches: number;
}

export function formatPenPrice(amount: number): string {
  return `S/ ${amount.toFixed(2)}`;
}

const PROPORTION_META: Record<
  NonNullable<DesignSpec["proporcionBase"]>,
  { label: string; size: string }
> = {
  "1/1": { label: "Cuadrada (1:1)", size: "1000 × 1000 px" },
  "3/4": { label: "Vertical (3:4)", size: "900 × 1200 px" },
  "4/3": { label: "Horizontal (4:3)", size: "1200 × 900 px" },
};

/**
 * Lee directamente los diseños activos en el selector de `/admin/diseno` (`spec.enSelector === true`).
 * Garantiza que Ayuda jamás liste diseños obsoletos ni contradiga `design-catalog.ts`.
 */
export function getActiveDesignGuideRows(): AyudaDesignGuideRow[] {
  return DESIGN_STRUCTURES.filter((d) => d.spec.enSelector).map((d) => {
    const base = d.spec.proporcionBase ?? "1/1";
    const meta = PROPORTION_META[base];
    return {
      id: d.id,
      nombre: d.spec.nombre,
      rubroSugerido: d.spec.rubroSugerido,
      proporcionLabel: meta.label,
      medidaSugerida: meta.size,
      flexible: Boolean(d.spec.formatosFoto && d.spec.formatosFoto.length > 0),
    };
  });
}

export const ACTIVE_DESIGN_ROWS: AyudaDesignGuideRow[] = getActiveDesignGuideRows();
export const ACTIVE_DESIGNS_COUNT = ACTIVE_DESIGN_ROWS.length;
export const EMPRENDEDOR_PRICE_LABEL = formatPenPrice(PLANS.emprendedor.price);

/**
 * 5 dudas frecuentes mostradas arriba como accesos rápidos.
 */
export const AYUDA_QUICK_FAQS: AyudaQuickFaq[] = [
  {
    id: "faq-subir-producto",
    label: "¿Cómo subo mi primer producto?",
    chapterId: "productos",
    itemId: "agregar-producto",
  },
  {
    id: "faq-diseno-fotos",
    label: "¿Qué diseño y medida de foto elegir?",
    chapterId: "diseno",
    itemId: "elegir-estructura",
  },
  {
    id: "faq-pago-yape",
    label: "¿Cómo pago y renuevo mi plan?",
    chapterId: "plan",
    itemId: "como-renovar",
  },
  {
    id: "faq-vendedores",
    label: "¿Cómo agrego varios vendedores?",
    chapterId: "vendedores",
    itemId: "turnos-vendedores",
  },
  {
    id: "faq-pausa",
    label: "¿Qué pasa si vence mi plan?",
    chapterId: "plan",
    itemId: "que-pasa-si-vence",
  },
];

export const AYUDA_CHAPTERS: AyudaChapterData[] = [
  {
    id: "empezar",
    icon: "rocket",
    title: "1. Empezar de cero",
    subtitle: "Tu catálogo listo en minutos desde el celular",
    items: [
      {
        id: "catalogo-nace-limpio",
        question: "¿Cómo nace mi catálogo al registrarme?",
        paragraphs: [
          "Cuando te registras, tu catálogo ya existe y nace limpio, listo para que cargues tus propios productos reales sin tener que borrar ejemplos.",
          "Empiezas con 7 días de prueba del plan Catálogo Pro para probar todas las funciones desde el primer día.",
        ],
        steps: [
          "Configuración: revisa el nombre de tu negocio, tu WhatsApp y tu enlace web.",
          "Productos: sube al menos 5 productos con foto y precio para que tu tienda se vea completa.",
          "Diseño: elige uno de los diseños disponibles y ajusta el color de tu marca.",
        ],
        tip: "Empieza por Configuración antes de elegir el diseño, así tu WhatsApp y tu enlace quedan listos desde el inicio.",
        keywords: ["empezar", "registro", "limpio", "prueba", "7 dias", "nuevo", "primer dia", "ejemplo"],
      },
    ],
  },
  {
    id: "productos",
    icon: "package",
    title: "2. Productos, ofertas y precios por mayor",
    subtitle: "Subir productos, ocultar precios, variantes y mayoreo",
    items: [
      {
        id: "agregar-producto",
        question: "¿Cómo agrego un producto o pongo 'A consultar'?",
        paragraphs: [
          "Entra a Productos y toca Nuevo Producto. El nombre, el precio y la categoría son lo principal. Una buena foto ayuda mucho a vender más.",
          "Si el precio varía según el pedido, activa la opción «No quiero mostrar el precio». Tu catálogo mostrará «A consultar» en vez de un monto.",
          "También puedes subir varios productos a la vez usando Carga Rápida por Fotos.",
        ],
        tip: "Puedes crear una categoría nueva sin salir del formulario tocando el botón + junto al selector de categoría.",
        keywords: ["producto", "precio", "a consultar", "no quiero mostrar el precio", "carga rapida", "categoria", "subir"],
      },
      {
        id: "ofertas-orden-ocultar",
        question: "¿Cómo pongo ofertas, ordeno u oculto productos agotados?",
        paragraphs: [
          "En Ofertas: activa En oferta e ingresa el precio anterior (saldrá tachado) y el precio actual.",
          "Para ordenar: usa las flechas ▲ y ▼ en cada producto. El orden se guarda solo y es el mismo que verán tus clientes.",
          "Si algo se agotó, apaga el interruptor Visible. Así sale del catálogo público pero sigue guardado en tu panel para cuando vuelva.",
        ],
        keywords: ["oferta", "descuento", "ordenar", "subir", "bajar", "ocultar", "agotado", "visible", "destacar"],
      },
      {
        id: "precios-por-mayor",
        question: "¿Cómo funcionan los precios por mayor?",
        paragraphs: [
          "Desde el plan Emprendedor puedes activar Precios por mayor en Diseño para mostrar precios escalonados por cantidad (por ejemplo: desde 6 o 12 unidades).",
          "Luego, al editar cada producto en Productos, agregas los tramos de cantidad y precio mayorista. Tu cliente verá el precio por mayor automáticamente al sumar unidades al carrito.",
        ],
        keywords: ["mayor", "mayorista", "mayoreo", "docena", "tramos", "cantidad", "escalonado"],
      },
    ],
  },
  {
    id: "imagenes",
    icon: "image",
    title: "3. Las fotos de tu catálogo",
    subtitle: "Medidas sugeridas por diseño, logo y portada",
    items: [
      {
        id: "medidas-fotos",
        question: "¿Qué medida de foto conviene usar según mi diseño?",
        paragraphs: [
          `Dizi tiene ${ACTIVE_DESIGNS_COUNT} diseños disponibles. Cada uno trae una proporción base, y además puedes cambiar si prefieres fotos cuadradas, verticales o completas desde Diseño.`,
          "Al subir cualquier foto (hasta 50 MB), Dizi la optimiza automáticamente para que tu catálogo cargue rápido en el celular sin que tengas que hacer nada manual.",
        ],
        showDesignsTable: true,
        tip: "Usa luz natural y el mismo fondo liso para todos tus productos: hace que tu tienda se vea ordenada y confiable.",
        keywords: ["foto", "imagen", "medida", "proporcion", "cortada", "tamano", "cuadrada", "vertical", "diseno"],
      },
      {
        id: "logo-y-portada",
        question: "¿Qué medida usar para el logo y la portada?",
        paragraphs: [
          "Logo: cuadrado de 500 × 500 px. Se muestra recortado en círculo, así que deja un poco de espacio libre alrededor.",
          "Portada (banner): horizontal, ideal 1600 × 700 px o más. Evita poner texto importante en los bordes porque en celular se recortan los costados.",
        ],
        keywords: ["logo", "portada", "banner", "circulo", "recorte"],
      },
    ],
  },
  {
    id: "diseno",
    icon: "palette",
    title: "4. Elegir el diseño",
    subtitle: "Los diseños disponibles, colores y vista previa",
    items: [
      {
        id: "elegir-estructura",
        question: "¿Cómo cambio el diseño y los colores de mi catálogo?",
        paragraphs: [
          `En la pantalla Diseño encuentras los ${ACTIVE_DESIGNS_COUNT} diseños activos (${ACTIVE_DESIGN_ROWS.map((d) => d.nombre).join(", ")}). Todos están disponibles en todos los planes.`,
          "Puedes elegir un tema de color listo o ajustar tus propios colores, el tipo de letra, el formato de fotos y las opciones de tu portada.",
          "Toca Vista previa para revisar cómo se ve tu tienda tanto en celular como en computadora antes de publicar.",
        ],
        warn: "Recuerda tocar Guardar cambios (en la barra inferior de tu celular o arriba en computadora) para que los cambios se vean en tu catálogo.",
        keywords: ["diseno", "plantilla", "estructura", "colores", "tema", "vista previa", "guardar", "grilla", "bite", "bloom", "nature", "vitrina", "perfil"],
      },
    ],
  },
  {
    id: "bio",
    icon: "link",
    title: "5. Link en Bio",
    subtitle: "Tu tarjeta de presentación para Instagram y TikTok",
    items: [
      {
        id: "que-es-link-bio",
        question: "¿Para qué sirve el Link en Bio y cuándo usarlo?",
        paragraphs: [
          "Es una página corta pensada para poner en tu biografía de Instagram, TikTok o Facebook. Muestra tu foto, descripción, botón directo de WhatsApp, redes sociales, enlaces rápidos y acceso a tu catálogo.",
          "Usa Link en Bio en el perfil de tus redes, y envía el enlace directo de tu Catálogo cuando alguien te pida ver precios o productos.",
        ],
        tip: "En Link en Bio toca Guardar cambios en la barra inferior del celular para publicar tus enlaces nuevos o editados.",
        keywords: ["bio", "link en bio", "instagram", "tiktok", "redes", "enlaces", "biografia"],
      },
    ],
  },
  {
    id: "promociona",
    icon: "megaphone",
    title: "6. Promociona (imágenes para estados)",
    subtitle: "Crea imágenes listas para WhatsApp, historias y redes",
    items: [
      {
        id: "usar-promociona",
        question: "¿Cómo creo imágenes para mis estados e historias?",
        paragraphs: [
          "En Promociona puedes elegir cualquiera de tus productos (o un resumen de tu catálogo) y Dizi arma una imagen lista con tu foto, precio, nombre de tienda y código QR.",
          "Elige el estilo que más te guste, descarga o comparte directo a tus estados de WhatsApp, historias de Instagram o Facebook.",
        ],
        keywords: ["promociona", "marketing", "estados", "historias", "imagen", "publicar", "redes", "qr"],
      },
    ],
  },
  {
    id: "vendedores",
    icon: "users",
    title: "7. Varios vendedores (WhatsApp múltiple)",
    subtitle: "Reparte pedidos por turnos entre tu equipo",
    items: [
      {
        id: "turnos-vendedores",
        question: "¿Cómo agrego vendedores y cambio quién atiende hoy?",
        paragraphs: [
          "Con Catálogo Pro puedes tener hasta 3 vendedores activos y con Ilimitado hasta 5 (contando el número principal de tu tienda).",
          "En la pantalla Vendedores agregas el nombre y celular de cada vendedor. Cada mañana activas o apagas con un toque el interruptor «Atiende hoy» según quién esté de turno.",
          "Siempre queda al menos un vendedor atendiendo para que tu tienda nunca pierda mensajes. Cuando hay 2 o más activos, tu cliente elige con quién conversar.",
        ],
        keywords: ["vendedor", "vendedores", "equipo", "turnos", "atiende hoy", "whatsapp multiple", "numero"],
      },
    ],
  },
  {
    id: "config",
    icon: "settings",
    title: "8. Configuración y Libro de Reclamaciones",
    subtitle: "Nombre, WhatsApp, enlace web y datos legales",
    items: [
      {
        id: "nombre-whatsapp-enlace",
        question: "¿Cómo cambio mi WhatsApp o el enlace de mi tienda?",
        paragraphs: [
          "En Configuración cambias el nombre de tu tienda, tu enlace web y el número de WhatsApp que recibe todos los pedidos.",
          "Selecciona tu país, escribe tu celular y usa «Probar en WhatsApp» para confirmar que abre tu chat correctamente antes de guardar.",
        ],
        warn: "Tu enlace es tuyo mientras tu cuenta esté en uso. Un catálogo en pausa conserva su enlace por al menos 90 días; pasado ese plazo sin actividad, podremos liberarlo avisándote antes por WhatsApp.",
        linkToTerminos: true,
        keywords: ["configuracion", "whatsapp", "telefono", "enlace", "slug", "90 dias", "terminos", "pais"],
      },
      {
        id: "libro-reclamaciones",
        question: "¿Cómo activo y atiendo el Libro de Reclamaciones?",
        paragraphs: [
          "En Configuración activa el Libro de Reclamaciones e ingresa tu RUC (11 dígitos), Razón Social y Dirección Fiscal.",
          "Los reclamos llegan a la sección Reclamaciones de tu panel. Tienes un plazo legal de 15 días hábiles para responder y debes enviar tu respuesta al cliente por WhatsApp o correo (guardar en el sistema solo deja constancia interna).",
        ],
        keywords: ["libro", "reclamaciones", "indecopi", "ruc", "queja", "reclamo", "15 dias"],
      },
    ],
  },
  {
    id: "compartir",
    icon: "share",
    title: "9. Compartir y recibir pedidos",
    subtitle: "Cómo llega el pedido a tu WhatsApp, categorías y PDF",
    items: [
      {
        id: "como-llega-pedido",
        question: "¿Cómo me llega un pedido por WhatsApp?",
        paragraphs: [
          "Tu cliente elige productos en tu catálogo y toca pedir. Se abre su WhatsApp con el mensaje ya escrito (productos, cantidades y total) listo para enviarte.",
          "También puedes compartir el enlace directo a una categoría puntual desde Productos → Categorías (botón Copiar link) o descargar tu catálogo en PDF en los planes de pago.",
        ],
        warn: "El pedido llega como un mensaje de WhatsApp, no como un pago automático. Tú coordinas el pago y la entrega en el chat, como siempre.",
        keywords: ["compartir", "pedido", "whatsapp", "carrito", "categoria", "pdf", "qr", "vender"],
      },
    ],
  },
  {
    id: "plan",
    icon: "star",
    title: "10. Tu plan, pagos y referidos",
    subtitle: "Cómo pagar con Yape o transferencia, vencimientos y meses gratis",
    items: [
      {
        id: "como-renovar",
        question: "¿Cómo pago o renuevo mi plan?",
        paragraphs: [
          PAYMENT_INFO_TEXT,
          `Los planes de pago empiezan desde ${EMPRENDEDOR_PRICE_LABEL}/mes e incluyen: ${INCLUDED_SETUP_HELP_TEXT.toLowerCase()}.`,
        ],
        keywords: ["pago", "pagar", "yape", "transferencia", "renovar", "activar", "plan", "precio", "whatsapp", "configurar"],
      },
      {
        id: "que-pasa-si-vence",
        question: "¿Qué pasa si vence mi prueba o mi plan?",
        paragraphs: [
          `No se borra nada. Cuentas con ${GRACE_DAYS} días de gracia después del vencimiento.`,
          `Si no renuevas, tu catálogo entra en pausa comercial: tus clientes ven tu logo, nombre y botón directo a tu WhatsApp. Tus productos, diseño y enlace quedan guardados (tu enlace se conserva al menos 90 días) y todo vuelve a activarse al instante al elegir un plan desde ${EMPRENDEDOR_PRICE_LABEL}.`,
        ],
        keywords: ["vence", "vencimiento", "pausa", "gracia", "3 dias", "borra", "renovacion", "90 dias"],
      },
      {
        id: "referidos",
        question: "¿Cómo gano meses gratis invitando otras tiendas?",
        paragraphs: [
          "En Mi Plan tienes tu enlace personal de invitación. Por cada tienda que recomiendes y contrate un plan de pago, ambos reciben 1 mes gratis sumado a su suscripción.",
          "La recompensa es siempre tiempo de servicio en Dizi, no dinero en efectivo.",
        ],
        keywords: ["referidos", "invitar", "mes gratis", "recomendar", "enlace de invitacion"],
      },
    ],
  },
  {
    id: "problemas",
    icon: "wrench",
    title: "11. Si algo no funciona",
    subtitle: "Soluciones rápidas a los problemas más comunes",
    items: [
      {
        id: "no-se-actualiza",
        question: "Cambié el diseño o un dato y no se actualiza",
        paragraphs: [
          "Revisa que hayas tocado Guardar cambios antes de salir. Si ya guardaste, cierra la pestaña de tu catálogo y vuélvelo a abrir para refrescar la memoria del navegador.",
        ],
        keywords: ["actualiza", "guardar", "cambios", "cache", "recargar", "diseno"],
      },
      {
        id: "limite-productos",
        question: "No me deja subir más productos",
        paragraphs: [
          "Si el botón Nuevo Producto muestra un candado, llegaste al límite de productos de tu plan actual. Puedes borrar productos que ya no vendes o subir de plan desde Mi Plan.",
        ],
        keywords: ["limite", "candado", "no me deja", "subir", "mas productos", "tope"],
      },
      {
        id: "cliente-no-ve-catalogo",
        question: "Mi cliente dice que no ve el catálogo o que está en pausa",
        paragraphs: [
          "Verifica que copiaste el enlace completo desde Configuración o Inicio, y revisa en Mi Plan que tu suscripción no haya vencido y pasado los días de gracia.",
        ],
        keywords: ["no ve", "pausa", "enlace", "roto", "cliente", "catalogo"],
      },
      {
        id: "pedido-no-llega-whatsapp",
        question: "El pedido no me llega a WhatsApp",
        paragraphs: [
          "Revisa en Configuración que tu país y tu número de celular estén bien escritos y toca «Probar en WhatsApp» para confirmar que abre tu chat.",
          "Si usas varios vendedores, revisa en Vendedores que el número correcto esté marcado como «Atiende hoy».",
        ],
        keywords: ["whatsapp", "no llega", "pedido", "numero", "probar", "vendedores"],
      },
      {
        id: "foto-cortada",
        question: "Subí una foto y se ve cortada",
        paragraphs: [
          "En Diseño puedes cambiar el formato de fotos (cuadrada, vertical o completa sin recorte) o usar la medida sugerida del capítulo 3 para tu diseño actual.",
        ],
        keywords: ["foto", "cortada", "recorte", "proporcion", "completa"],
      },
    ],
  },
];

/**
 * Normaliza texto para búsqueda en español: minúsculas, sin tildes ni signos extra.
 */
export function normalizeAyudaText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Filtra capítulos e ítems en cliente sin librerías externas.
 * Exige que TODAS las palabras buscadas aparezcan en el ítem o en su capítulo.
 */
export function filterAyudaChapters(
  chapters: AyudaChapterData[],
  rawQuery: string,
): AyudaSearchResult {
  const normalized = normalizeAyudaText(rawQuery);
  const tokens = normalized ? normalized.split(" ").filter(Boolean) : [];

  if (tokens.length === 0) {
    const all = chapters.map((chapter) => ({ chapter, matchedItems: chapter.items }));
    const totalMatches = all.reduce((acc, entry) => acc + entry.matchedItems.length, 0);
    return { query: rawQuery, tokens: [], chapters: all, totalMatches };
  }

  const matchedChapters: FilteredAyudaChapter[] = [];
  let totalMatches = 0;

  for (const chapter of chapters) {
    const chapterHaystack = normalizeAyudaText(`${chapter.title} ${chapter.subtitle}`);
    const matchedItems = chapter.items.filter((item) => {
      const itemHaystack = normalizeAyudaText(
        [
          chapterHaystack,
          item.question,
          ...item.paragraphs,
          ...(item.steps ?? []),
          item.tip ?? "",
          item.warn ?? "",
          ...item.keywords,
        ].join(" "),
      );
      return tokens.every((tok) => itemHaystack.includes(tok));
    });

    if (matchedItems.length > 0) {
      matchedChapters.push({ chapter, matchedItems });
      totalMatches += matchedItems.length;
    }
  }

  return {
    query: rawQuery,
    tokens,
    chapters: matchedChapters,
    totalMatches,
  };
}
