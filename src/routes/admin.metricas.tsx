import { createFileRoute } from "@tanstack/react-router";
import { AdminMetricasPage } from "@/components/admin/AdminMetricasPage";

export const Route = createFileRoute("/admin/metricas")({
  component: AdminMetricasPage,
});
