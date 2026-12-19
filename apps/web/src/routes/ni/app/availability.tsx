import { AvailabilityScreen } from "@/components/mini-app/pages/AvailabilityScreen";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/ni/app/availability")({
	component: AvailabilityScreen,
});
