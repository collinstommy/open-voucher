import { FeedbackScreen } from "@/components/mini-app/pages/FeedbackScreen";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/app/feedback")({
	component: FeedbackScreen,
});
