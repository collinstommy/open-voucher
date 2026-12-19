import { createFileRoute } from "@tanstack/react-router";
import { AdminEvalsPage } from "@/components/admin/AdminEvalsPage";

export const Route = createFileRoute("/admin/evals")({
	component: AdminEvalsPage,
});
