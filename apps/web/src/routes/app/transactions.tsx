import { TransactionsScreen } from "@/components/mini-app/pages/TransactionsScreen";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/app/transactions")({
	component: TransactionsScreen,
});
