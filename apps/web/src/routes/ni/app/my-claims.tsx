import { MyClaimsScreen } from "@/components/mini-app/pages/MyClaimsScreen";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/ni/app/my-claims")({
	component: MyClaimsScreen,
});
