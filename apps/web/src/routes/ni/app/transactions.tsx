import { TransactionsScreen } from "@/components/mini-app/pages/TransactionsScreen";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/ni/app/transactions")({
	component: TransactionsScreen,
});
