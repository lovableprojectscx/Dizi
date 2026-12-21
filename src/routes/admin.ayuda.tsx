import { createFileRoute } from "@tanstack/react-router";
import { AyudaContent } from "@/components/ayuda/AyudaContent";

export const Route = createFileRoute("/admin/ayuda")({
  component: AdminAyudaPage,
});

function AdminAyudaPage() {
  return <AyudaContent inAdminPanel />;
}
