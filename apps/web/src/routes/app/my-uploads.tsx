import { createFileRoute } from "@tanstack/react-router";
import { MyUploadsScreen } from "@/components/mini-app/pages/MyUploadsScreen";

export const Route = createFileRoute("/app/my-uploads")({
	component: MyUploadsScreen,
});
