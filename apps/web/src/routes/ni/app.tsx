import { MiniAppLayout } from "@/components/mini-app/MiniAppLayout";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/ni/app")({
	head: () => ({
		scripts: [
			{
				src: "https://telegram.org/js/telegram-web-app.js",
			},
		],
	}),
	component: MiniAppLayout,
});
