import { createFileRoute } from "@tanstack/react-router";
import { AdminFeedbackPage } from "@/components/admin/AdminFeedbackPage";

export const Route = createFileRoute("/ni/admin/feedback")({
	component: AdminFeedbackPage,
});
