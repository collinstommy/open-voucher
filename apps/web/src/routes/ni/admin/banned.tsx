import { createFileRoute } from "@tanstack/react-router";
import { AdminBannedPage } from "@/components/admin/AdminBannedPage";

export const Route = createFileRoute("/ni/admin/banned")({
	component: AdminBannedPage,
});
