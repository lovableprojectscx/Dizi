import { createFileRoute } from "@tanstack/react-router";
import { AdminVendedoresPage } from "@/components/admin/AdminVendedoresPage";

export const Route = createFileRoute("/admin/vendedores")({
  component: AdminVendedoresPage,
});
