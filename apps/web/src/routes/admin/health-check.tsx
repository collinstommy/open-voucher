import { createFileRoute } from "@tanstack/react-router";
import { AdminHealthCheckPage } from "@/components/admin/AdminHealthCheckPage";

export const Route = createFileRoute("/admin/health-check")({
	component: AdminHealthCheckPage,
});
