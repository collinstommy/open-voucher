import { BalanceHero } from "@/components/mini-app/BalanceHero";
import { MenuRow } from "@/components/mini-app/MenuRow";
import { SharePanel } from "@/components/mini-app/SharePanel";
import { getMenuItems } from "@/components/mini-app/menuConfig";
import { useMiniAppRoute } from "@/components/mini-app/MiniAppRouteContext";
import { useUserAuth } from "@/hooks/useUserAuth";
import { openDiscordLink } from "@/lib/openDiscordLink";
import { openDonateLink } from "@/lib/openDonateLink";
import { api } from "@open-voucher/backend/convex/_generated/api";
import { getMiniAppShareContent } from "@open-voucher/backend/src/lib/miniAppContent";
import { useMutation } from "convex/react";
import { useEffect, useState } from "react";

export function MiniAppHome() {
	const route = useMiniAppRoute();
	const { profile, environment } = route;
	const [showShare, setShowShare] = useState(false);
	const recordEvent = useMutation(api.analytics.recordEvent);
	const menuItems = getMenuItems(profile, environment);
	const share = getMiniAppShareContent(profile, environment);

	const handleMenuClick = (id: string) => {
		recordEvent({ action: `menu_click:${id}` });
		if (id === "share") {
			setShowShare(true);
		} else if (id === "donate") {
			openDonateLink();
		} else if (id === "discord") {
			openDiscordLink();
		}
	};

	const handleShare = (method: string) => {
		recordEvent({ action: `share_click:${method}` });
	};

	const { user } = useUserAuth();

	useEffect(() => {
		recordEvent({ action: "page_view_app_menu" });
	}, [recordEvent]);
	if (!user) return null;

	return (
		<div className="flex flex-col flex-1 min-h-0">
			<BalanceHero coins={user.coins} />
			<div className="flex-1 p-4 space-y-3 bg-white overflow-auto">
				{menuItems.map((item) => (
					<MenuRow
						key={item.id}
						item={item}
						onExternalClick={() => handleMenuClick(item.id)}
						onItemClick={handleMenuClick}
					/>
				))}
			</div>

			<SharePanel
				open={showShare}
				onClose={() => setShowShare(false)}
				url={share.url}
				text={share.text}
				onShare={handleShare}
			/>
		</div>
	);
}
