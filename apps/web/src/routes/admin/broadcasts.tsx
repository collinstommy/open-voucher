import { createFileRoute } from "@tanstack/react-router";
import { AdminBroadcastsPage } from "@/components/admin/AdminBroadcastsPage";

export const Route = createFileRoute("/admin/broadcasts")({
	component: AdminBroadcastsPage,
});
