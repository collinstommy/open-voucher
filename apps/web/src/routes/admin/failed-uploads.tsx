import { createFileRoute } from "@tanstack/react-router";
import { AdminFailedUploadsPage } from "@/components/admin/AdminFailedUploadsPage";

export const Route = createFileRoute("/admin/failed-uploads")({
	component: AdminFailedUploadsPage,
});
