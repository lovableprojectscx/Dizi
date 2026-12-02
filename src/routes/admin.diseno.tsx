import { createFileRoute } from "@tanstack/react-router";
import { DisenoUnificadoPage } from "@/components/admin/DisenoUnificadoPage";

export const Route = createFileRoute("/admin/diseno")({
  component: DisenoUnificadoPage,
});
