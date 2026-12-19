import {
	buildMiniAppHref,
	type MiniAppHref,
} from "@open-voucher/backend/src/lib/miniAppRouting";
import {
	getAvailabilitySummary,
	getMiniAppShareContent,
} from "@open-voucher/backend/src/lib/miniAppContent";
import {
	IE_PROFILE,
	type Environment,
	type RegionalProfile,
} from "@open-voucher/backend/src/lib/regionalConfig";

export type MenuItemId =
	| "availability"
	| "my-uploads"
	| "my-claims"
	| "transactions"
	| "faq"
	| "feedback"
	| "discord"
	| "share"
	| "donate";

export type MenuItem = {
	id: MenuItemId;
	label: string;
	description: string;
	href?: MiniAppHref;
	external?: boolean;
	icon: string;
	iconClass: string;
};

export function getMenuItems(
	profile: RegionalProfile,
	environment: Environment = "development",
): MenuItem[] {
	const href = (screen: Parameters<typeof buildMiniAppHref>[1]) =>
		buildMiniAppHref(profile.region, screen);
	const share = getMiniAppShareContent(profile, environment);
	const availabilitySummary = getAvailabilitySummary(profile);

	return [
		{
			id: "my-uploads",
			label: "My Uploads",
			description: "Mark vouchers you've used",
			href: href("my-uploads"),
			icon: "🔄",
			iconClass: "bg-red-100 text-red-600",
		},
		{
			id: "my-claims",
			label: "My Claims",
			description: "Return vouchers to the pool",
			href: href("my-claims"),
			icon: "↩️",
			iconClass: "bg-amber-100 text-amber-600",
		},
		{
			id: "transactions",
			label: "Transactions",
			description: "Earned and spent coins",
			href: href("transactions"),
			icon: "📋",
			iconClass: "bg-green-100 text-green-600",
		},
		{
			id: "donate",
			label: "Donate",
			description: "buymeacoffee.com/openvouchers",
			external: true,
			icon: "☕",
			iconClass: "bg-yellow-100 text-yellow-600",
		},
		{
			id: "availability",
			label: "Voucher availability",
			description: `${availabilitySummary} stock levels`,
			href: href("availability"),
			icon: "📊",
			iconClass: "bg-pink-100 text-pink-600",
		},
		{
			id: "share",
			label: "Share with friends",
			description: share.description,
			external: true,
			icon: "🔗",
			iconClass: "bg-blue-100 text-blue-600",
		},
		{
			id: "faq",
			label: "FAQ",
			description: "How the community works",
			href: href("faq"),
			icon: "❓",
			iconClass: "bg-purple-100 text-purple-600",
		},
		{
			id: "feedback",
			label: "Give feedback",
			description: "Bugs, ideas, praise",
			href: href("feedback"),
			icon: "💬",
			iconClass: "bg-orange-100 text-orange-600",
		},
		{
			id: "discord",
			label: "Join our Discord",
			description: "Chat with the community",
			external: true,
			icon: "👥",
			iconClass: "bg-indigo-100 text-indigo-600",
		},
	];
}

export const MENU_ITEMS = getMenuItems(IE_PROFILE, "development");
