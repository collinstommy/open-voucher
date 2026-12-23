import { MiniAppHome } from "@/components/mini-app/pages/MiniAppHome";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/ni/app/")({
	component: MiniAppHome,
});
