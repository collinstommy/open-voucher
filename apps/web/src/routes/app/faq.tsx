import { createFileRoute } from "@tanstack/react-router";
import { FaqScreen } from "@/components/mini-app/pages/FaqScreen";

export const Route = createFileRoute("/app/faq")({
	validateSearch: (search: Record<string, unknown>) => ({
		item: typeof search.item === "string" ? search.item : undefined,
	}),
	component: FaqRoute,
});

function FaqRoute() {
	const { item } = Route.useSearch();
	return <FaqScreen openId={item} />;
}
