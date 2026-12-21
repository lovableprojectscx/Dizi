import { createFileRoute } from "@tanstack/react-router";
import { AyudaContent } from "@/components/ayuda/AyudaContent";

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

function AyudaPage() {
  return <AyudaContent />;
}
