import { createFileRoute } from "@tanstack/react-router";
import { AdminAnalyticsPage } from "@/components/admin/AdminAnalyticsPage";

export const Route = createFileRoute("/ni/admin/analytics")({
	component: AdminAnalyticsPage,
});
