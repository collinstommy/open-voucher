import { createFileRoute } from "@tanstack/react-router";
import LandingPage from "@/components/LandingPage";
import LandingPrototype from "@/components/LandingPrototype";
import { sharingMeta, websiteEnvironment } from "@/lib/publicWebsite";

export const Route = createFileRoute("/")({
	validateSearch: (search: Record<string, unknown>): { variant?: number } => {
		const value = Number(search.variant);
		return Number.isInteger(value) && value >= 1 && value <= 10
			? { variant: value }
			: {};
	},
	head: () => ({
		meta: sharingMeta(
			"Open Vouchers | Swap Dunnes vouchers in Ireland and Northern Ireland",
			"Share spare Dunnes vouchers and earn coins for your next shop. Join Ireland (€) or Northern Ireland (£) on Telegram.",
			"/",
			websiteEnvironment,
		),
	}),
	component:
		import.meta.env.DEV || import.meta.env.VITE_DEPLOYMENT === "dev"
			? LandingPrototype
			: LandingPage,
});
