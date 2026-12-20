import { createFileRoute } from "@tanstack/react-router";
import { AdminChecksPage } from "@/components/admin/AdminChecksPage";

export const Route = createFileRoute("/admin/checks")({
	component: AdminChecksPage,
});
