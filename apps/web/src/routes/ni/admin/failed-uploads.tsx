import { createFileRoute } from "@tanstack/react-router";
import { AdminFailedUploadsPage } from "@/components/admin/AdminFailedUploadsPage";

export const Route = createFileRoute("/ni/admin/failed-uploads")({
	component: AdminFailedUploadsPage,
});
