import { createFileRoute } from "@tanstack/react-router";
import { AdminWrappedPage } from "@/components/admin/AdminWrappedPage";

export const Route = createFileRoute("/admin/wrapped")({
	component: AdminWrappedPage,
});
