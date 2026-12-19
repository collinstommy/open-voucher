import { createFileRoute } from "@tanstack/react-router";
import type { Id } from "@open-voucher/backend/convex/_generated/dataModel";
import { AdminUserDetailPage } from "@/components/admin/AdminUserDetailPage";

export const Route = createFileRoute("/ni/admin/users/$userId")({
	component: UserDetailRoute,
});

function UserDetailRoute() {
	const { userId } = Route.useParams();
	return <AdminUserDetailPage userId={userId as Id<"users">} />;
}
