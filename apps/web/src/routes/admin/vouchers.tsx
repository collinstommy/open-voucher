import { createFileRoute } from "@tanstack/react-router";
import { AdminVouchersPage } from "@/components/admin/AdminVouchersPage";

export const Route = createFileRoute("/admin/vouchers")({
	component: AdminVouchersPage,
});
