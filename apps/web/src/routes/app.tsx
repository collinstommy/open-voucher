import { createFileRoute } from "@tanstack/react-router";
import { MiniAppLayout } from "@/components/mini-app/MiniAppLayout";

export const Route = createFileRoute("/app")({
	head: () => ({
		scripts: [
			{
				src: "https://telegram.org/js/telegram-web-app.js",
			},
		],
	}),
	component: MiniAppLayout,
});
