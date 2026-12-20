import type { Id } from "@open-voucher/backend/convex/_generated/dataModel";
import { createFileRoute } from "@tanstack/react-router";
import { AdminUserDetailPage } from "@/components/admin/AdminUserDetailPage";

export const Route = createFileRoute("/admin/users/$userId")({
	component: AdminUserDetailRoute,
});

function AdminUserDetailRoute() {
	const { userId } = Route.useParams();
	return <AdminUserDetailPage userId={userId as Id<"users">} />;
}
