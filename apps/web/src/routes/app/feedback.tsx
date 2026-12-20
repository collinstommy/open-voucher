import { createFileRoute } from "@tanstack/react-router";
import { FeedbackScreen } from "@/components/mini-app/pages/FeedbackScreen";

export const Route = createFileRoute("/app/feedback")({
	component: FeedbackScreen,
});
