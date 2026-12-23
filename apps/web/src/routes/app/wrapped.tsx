import { createFileRoute } from "@tanstack/react-router";
import { WrappedScreen } from "@/components/mini-app/pages/WrappedScreen";

export const Route = createFileRoute("/app/wrapped")({
	component: WrappedScreen,
});
