import { AppHeader } from "@/components/mini-app/AppHeader";
import { useMiniAppRoute } from "@/components/mini-app/MiniAppRouteContext";
import { FaqAccordion } from "@/components/mini-app/FaqAccordion";
import { getAppFaqItems } from "@/lib/faqContent";

export function FaqScreen({ openId }: { openId?: string }) {
	const { profile } = useMiniAppRoute();

	return (
		<div className="flex flex-col flex-1 min-h-0">
			<AppHeader title="FAQ" />
			<div className="flex-1 overflow-auto bg-slate-50 p-4">
				<FaqAccordion items={getAppFaqItems(profile)} openId={openId} />
			</div>
		</div>
	);
}
