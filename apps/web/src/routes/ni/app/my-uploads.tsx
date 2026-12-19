import { MyUploadsScreen } from "@/components/mini-app/pages/MyUploadsScreen";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/ni/app/my-uploads")({
	component: MyUploadsScreen,
});
