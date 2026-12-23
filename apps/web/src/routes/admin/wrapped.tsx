import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/wrapped")({
	beforeLoad: () => {
		throw redirect({ to: "/admin/broadcasts", replace: true });
	},
});
