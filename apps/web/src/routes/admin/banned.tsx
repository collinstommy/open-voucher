import { createFileRoute } from "@tanstack/react-router";
import { AdminBannedPage } from "@/components/admin/AdminBannedPage";

export const Route = createFileRoute("/admin/banned")({
	component: AdminBannedPage,
});
