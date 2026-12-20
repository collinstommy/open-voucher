import { createFileRoute } from "@tanstack/react-router";
import { MyClaimsScreen } from "@/components/mini-app/pages/MyClaimsScreen";

export const Route = createFileRoute("/app/my-claims")({
	component: MyClaimsScreen,
});
