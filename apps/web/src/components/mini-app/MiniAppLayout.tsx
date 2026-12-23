import { Outlet } from "@tanstack/react-router";
import { AppShell } from "@/components/mini-app/AppShell";
import { useUserAuth } from "@/hooks/useUserAuth";

export function MiniAppLayout() {
	const { user, isLoading } = useUserAuth();

	if (isLoading || !user) {
		return (
			<AppShell>
				<div className="flex flex-1 items-center justify-center text-slate-500">
					Signing in…
				</div>
			</AppShell>
		);
	}

	return (
		<AppShell>
			<Outlet />
		</AppShell>
	);
}
