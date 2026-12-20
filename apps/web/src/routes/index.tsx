import { createFileRoute } from "@tanstack/react-router";
import LandingPage from "@/components/LandingPage";
import { sharingMeta, websiteEnvironment } from "@/lib/publicWebsite";

export const Route = createFileRoute("/")({
	head: () => ({
		meta: sharingMeta(
			"Open Vouchers | Swap Dunnes vouchers in Ireland and Northern Ireland",
			"Share spare Dunnes vouchers and earn coins for your next shop. Join Ireland (€) or Northern Ireland (£) on Telegram.",
			"/",
			websiteEnvironment,
		),
	}),
	component: LandingPage,
});
