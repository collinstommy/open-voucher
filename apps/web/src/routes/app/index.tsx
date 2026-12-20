import { createFileRoute } from "@tanstack/react-router";
import { MiniAppHome } from "@/components/mini-app/pages/MiniAppHome";

export const Route = createFileRoute("/app/")({
	component: MiniAppHome,
});
