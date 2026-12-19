import { createFileRoute } from "@tanstack/react-router";
import { AdminHomePage } from "@/components/admin/AdminHomePage";

export const Route = createFileRoute("/ni/admin/")({
	component: AdminHomePage,
});
