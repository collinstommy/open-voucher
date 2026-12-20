import { createFileRoute } from "@tanstack/react-router";
import { TransactionsScreen } from "@/components/mini-app/pages/TransactionsScreen";

export const Route = createFileRoute("/app/transactions")({
	component: TransactionsScreen,
});
