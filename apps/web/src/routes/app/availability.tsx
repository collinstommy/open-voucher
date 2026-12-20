import { createFileRoute } from "@tanstack/react-router";
import { AvailabilityScreen } from "@/components/mini-app/pages/AvailabilityScreen";

export const Route = createFileRoute("/app/availability")({
	component: AvailabilityScreen,
});
